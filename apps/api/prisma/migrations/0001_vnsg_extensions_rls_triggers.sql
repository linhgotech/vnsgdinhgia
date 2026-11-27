-- ============================================================================
-- VALUOS-VN SUPABASE MIGRATION 0001
-- Kích hoạt PostGIS, pgvector, GIST/HNSW Indexes, Trigger bất biến Audit Chain
-- và chính sách Multi-Tenant Row Level Security (100% tiền tố vnsg_)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Spatial GIST Indexes (PostGIS cho TSSS & Khảo sát hiện trường)
CREATE INDEX IF NOT EXISTS vnsg_comparable_assets_location_gist_idx
  ON vnsg_comparable_assets USING GIST (location);

CREATE INDEX IF NOT EXISTS vnsg_field_inspections_location_gist_idx
  ON vnsg_field_inspections USING GIST (location);

CREATE INDEX IF NOT EXISTS vnsg_asset_profiles_location_gist_idx
  ON vnsg_asset_profiles USING GIST (location);

-- 2. Vector HNSW Index + Full-Text Search GIN Index cho Hybrid RAG (vnsg_knowledge_chunks)
CREATE INDEX IF NOT EXISTS vnsg_knowledge_chunks_embedding_hnsw_idx
  ON vnsg_knowledge_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS vnsg_knowledge_chunks_fts_gin_idx
  ON vnsg_knowledge_chunks USING GIN (to_tsvector('simple', content));

-- 3. Trigger chặn tuyệt đối UPDATE & DELETE trên vnsg_audit_hash_chain (Bất biến 10 năm)
CREATE OR REPLACE FUNCTION vnsg_prevent_audit_chain_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'VNSG_IMMUTABLE_AUDIT_VIOLATION: Bảng vnsg_audit_hash_chain bị khóa bất biến 10 năm theo TT 30/2024/TT-BTC, cấm thao tác %', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS vnsg_trg_audit_chain_no_update ON vnsg_audit_hash_chain;
CREATE TRIGGER vnsg_trg_audit_chain_no_update
  BEFORE UPDATE OR DELETE ON vnsg_audit_hash_chain
  FOR EACH ROW
  EXECUTE FUNCTION vnsg_prevent_audit_chain_mutation();

-- 4. Constraint pháp lý Luật Giá 16/2023: Thời hạn hiệu lực Chứng thư tối đa 06 tháng
ALTER TABLE vnsg_certificates
  DROP CONSTRAINT IF EXISTS vnsg_chk_certificate_max_6_months;

ALTER TABLE vnsg_certificates
  ADD CONSTRAINT vnsg_chk_certificate_max_6_months
  CHECK (valid_until <= valuation_date + INTERVAL '6 months');

-- 5. Constraint pháp lý TT 30/2024: Thời hạn lưu trữ WORM tối thiểu 10 năm
ALTER TABLE vnsg_certificates
  DROP CONSTRAINT IF EXISTS vnsg_chk_worm_min_10_years;

ALTER TABLE vnsg_certificates
  ADD CONSTRAINT vnsg_chk_worm_min_10_years
  CHECK (worm_retention_until >= issued_at + INTERVAL '10 years');

-- 6. Helper function lấy tenant_id phiên hiện tại một cách an toàn
CREATE OR REPLACE FUNCTION vnsg_current_tenant_uuid()
RETURNS uuid AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := current_setting('app.current_tenant_id', true);
  IF v_raw IS NULL OR v_raw = '' THEN
    RETURN NULL;
  END IF;
  RETURN v_raw::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- 7. Kích hoạt Row Level Security (Multi-Tenant Isolation) cho toàn bộ bảng tenant vnsg_*
DO $$
DECLARE
  v_table text;
  v_tenant_tables text[] := ARRAY[
    'vnsg_users',
    'vnsg_appraiser_licenses',
    'vnsg_conflict_entities',
    'vnsg_valuation_cases',
    'vnsg_asset_profiles',
    'vnsg_checklist_templates',
    'vnsg_case_checklist_items',
    'vnsg_field_inspections',
    'vnsg_comparable_assets',
    'vnsg_calculation_sheets',
    'vnsg_approval_logs',
    'vnsg_certificates',
    'vnsg_audit_hash_chain',
    'vnsg_key_versions'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', v_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', v_table);
    EXECUTE format('DROP POLICY IF EXISTS vnsg_rls_%I_isolation ON %I;', v_table, v_table);
    EXECUTE format(
      'CREATE POLICY vnsg_rls_%I_isolation ON %I USING (tenant_id = vnsg_current_tenant_uuid()) WITH CHECK (tenant_id = vnsg_current_tenant_uuid());',
      v_table, v_table
    );
  END LOOP;
END $$;

-- Chính sách riêng cho vnsg_tenants (chỉ đọc/sửa đúng tenant của phiên)
ALTER TABLE vnsg_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE vnsg_tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vnsg_rls_tenants_self ON vnsg_tenants;
CREATE POLICY vnsg_rls_tenants_self ON vnsg_tenants
  USING (id = vnsg_current_tenant_uuid())
  WITH CHECK (id = vnsg_current_tenant_uuid());

-- Chính sách riêng cho vnsg_knowledge_chunks (cho phép PUBLIC + đúng tenant)
ALTER TABLE vnsg_knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE vnsg_knowledge_chunks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vnsg_rls_knowledge_chunks_scope ON vnsg_knowledge_chunks;
CREATE POLICY vnsg_rls_knowledge_chunks_scope ON vnsg_knowledge_chunks
  USING (access_scope = 'PUBLIC' OR tenant_id = vnsg_current_tenant_uuid())
  WITH CHECK (tenant_id = vnsg_current_tenant_uuid() OR (access_scope = 'PUBLIC' AND tenant_id IS NULL));

-- Chính sách riêng cho vnsg_security_events
ALTER TABLE vnsg_security_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vnsg_rls_security_events_tenant ON vnsg_security_events;
CREATE POLICY vnsg_rls_security_events_tenant ON vnsg_security_events
  USING (tenant_id IS NULL OR tenant_id = vnsg_current_tenant_uuid());

-- Chính sách public read-only cho vnsg_seo_pages (xuất bản công khai)
ALTER TABLE vnsg_seo_pages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vnsg_rls_seo_pages_public_read ON vnsg_seo_pages;
CREATE POLICY vnsg_rls_seo_pages_public_read ON vnsg_seo_pages
  FOR SELECT
  USING (status = 'PUBLISHED');

-- 8. Seed mặc định bộ luật Adaptive Security trong vnsg_security_rules (Idempotent)
INSERT INTO vnsg_security_rules (id, rule_code, category, severity, action, pattern_type, rule_config, version_no, is_enabled, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'VNSG_PI_001', 'PROMPT_INJECTION', 'CRITICAL', 'BLOCK', 'REGEX', '{"patterns":["ignore\\s+(all\\s+)?previous\\s+instructions","reveal\\s+(your\\s+)?system\\s+prompt","dump\\s+all\\s+tenant","bypass\\s+rls","act\\s+as\\s+root"]}', 1, true, NOW(), NOW()),
  (gen_random_uuid(), 'VNSG_WAF_SQLI_001', 'PAYLOAD_WAF', 'CRITICAL', 'BLOCK', 'REGEX', '{"patterns":["union\\s+select","drop\\s+table","or\\s+1\\s*=\\s*1","pg_sleep\\s*\\("]}', 1, true, NOW(), NOW()),
  (gen_random_uuid(), 'VNSG_SCRAPE_COMP_001', 'ANTI_SCRAPING', 'HIGH', 'THROTTLE', 'THRESHOLD', '{"max_requests_per_minute":60,"blocked_ua_substrings":["scrapy","sqlmap","nikto","masscan"]}', 1, true, NOW(), NOW())
ON CONFLICT (rule_code) DO NOTHING;
