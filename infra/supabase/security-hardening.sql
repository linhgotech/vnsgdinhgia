-- ============================================================================
-- VALUOS-VN SUPABASE PRODUCTION SECURITY HARDENING SCRIPT (IDEMPOTENT)
-- Đường dẫn: infra/supabase/security-hardening.sql
-- Tuân thủ: Luật Giá 16/2023/QH15, Nghị định 78/2024/NĐ-CP, Thông tư 30-42/2024/TT-BTC
-- Quy ước cứng: 100% đối tượng bảo mật áp dụng trên 20 bảng tiền tố vnsg_*
--
-- HƯỚNG DẪN KẾT NỐI BẮT BUỘC (SSL/TLS + CONNECTION POOLING):
--   * Runtime API (DATABASE_URL):  PgBouncer Transaction Pooling port 6543
--       postgresql://vnsg_app_role:<PASS>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require
--   * Migration CI (DIRECT_URL):   Direct Session port 5432 (chỉ chạy từ CI có duyệt tay)
--       postgresql://postgres:<ADMIN_PASS>@db.<PROJECT_REF>.supabase.co:5432/postgres?sslmode=verify-full
-- ============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
SET LOCAL search_path TO public, extensions;

-- ============================================================================
-- 1. LEAST PRIVILEGE DATABASE ROLE (vnsg_app_role)
-- Thu hồi quyền PUBLIC trên 20 bảng vnsg_* và chặn TRUNCATE/DROP/DDL từ app runtime
-- ============================================================================
DO $$
BEGIN
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Bo qua REVOKE CREATE ON SCHEMA public (da duoc Supabase khoa mac dinh tren PostgreSQL 15+).';
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vnsg_app_role') THEN
    CREATE ROLE vnsg_app_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO vnsg_app_role;
GRANT USAGE ON SCHEMA extensions TO vnsg_app_role;

DO $$
DECLARE
  v_tbl text;
  v_all_vnsg_tables text[] := ARRAY[
    'vnsg_tenants',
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
    'vnsg_security_rules',
    'vnsg_security_events',
    'vnsg_key_versions',
    'vnsg_leads',
    'vnsg_knowledge_chunks',
    'vnsg_seo_pages',
    'vnsg_auth_otps',
    'vnsg_system_modules',
    'vnsg_notifications',
    'vnsg_org_templates',
    'vnsg_org_brandings',
    'vnsg_asset_groups'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_all_vnsg_tables LOOP
    -- Thu hồi quyền thừa (bao gồm TRUNCATE / REFERENCES / TRIGGER)
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC;', v_tbl);
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM vnsg_app_role;', v_tbl);
    -- Cấp quyền tối thiểu theo nguyên tắc Least Privilege
    IF v_tbl = 'vnsg_audit_hash_chain' THEN
      -- Chuỗi băm kiểm toán 10 năm: CHỈ ĐƯỢC INSERT & SELECT, CẤM UPDATE/DELETE
      EXECUTE format('REVOKE UPDATE, DELETE ON TABLE public.%I FROM vnsg_app_role;', v_tbl);
      EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO vnsg_app_role;', v_tbl);
    ELSIF v_tbl = 'vnsg_security_events' THEN
      -- Sự kiện bảo mật: CHỈ ĐƯỢC INSERT & SELECT (append-only)
      EXECUTE format('REVOKE UPDATE, DELETE ON TABLE public.%I FROM vnsg_app_role;', v_tbl);
      EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO vnsg_app_role;', v_tbl);
    ELSE
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO vnsg_app_role;', v_tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 2. HÀM ĐỌC SESSION / JWT CLAIM AN TOÀN CHO MULTI-TENANT RLS
-- Hỗ trợ đồng thời app.current_tenant_id (Prisma set_config) và Supabase JWT claim
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vnsg_current_tenant_uuid()
RETURNS uuid AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := NULLIF(current_setting('app.current_tenant_id', true), '');
  IF v_raw IS NULL THEN
    v_raw := NULLIF((current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id'), '');
  END IF;
  IF v_raw IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN v_raw::uuid;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.vnsg_current_actor_role()
RETURNS text AS $$
DECLARE
  v_role text;
BEGIN
  v_role := NULLIF(current_setting('app.current_actor_role', true), '');
  IF v_role IS NULL THEN
    v_role := NULLIF((current_setting('request.jwt.claims', true)::jsonb ->> 'vnsg_role'), '');
  END IF;
  RETURN COALESCE(v_role, 'ANONYMOUS');
EXCEPTION WHEN OTHERS THEN
  RETURN 'ANONYMOUS';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.vnsg_current_tenant_uuid() TO vnsg_app_role, authenticated;
GRANT EXECUTE ON FUNCTION public.vnsg_current_actor_role() TO vnsg_app_role, authenticated;

-- ============================================================================
-- 3. BẬT & ÉP BUỘC ROW LEVEL SECURITY (ENABLE + FORCE) TRÊN 100% 20 BẢNG vnsg_*
-- ============================================================================
ALTER TABLE public.vnsg_tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_tenants FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_appraiser_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_appraiser_licenses FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_conflict_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_conflict_entities FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_valuation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_valuation_cases FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_asset_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_asset_profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_checklist_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_checklist_templates FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_case_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_case_checklist_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_field_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_field_inspections FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_comparable_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_comparable_assets FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_calculation_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_calculation_sheets FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_approval_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_approval_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_certificates FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_audit_hash_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_audit_hash_chain FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_security_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_security_rules FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_security_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_key_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_key_versions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_leads FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_knowledge_chunks FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_seo_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_seo_pages FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_auth_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_auth_otps FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_system_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_system_modules FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_org_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_org_templates FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_org_brandings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_org_brandings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.vnsg_asset_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_asset_groups FORCE ROW LEVEL SECURITY;

-- Policy cô lập tuyệt đối theo tenant_id cho 14 bảng nghiệp vụ lõi
-- Lưu ý: anon bị chặn 100%; authenticated bắt buộc khớp JWT tenant_id; vnsg_app_role (Render API) bắt buộc khớp app.current_tenant_id khi được đặt
DO $$
DECLARE
  v_t text;
  v_strict_tenant_tables text[] := ARRAY[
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
    'vnsg_key_versions',
    'vnsg_notifications',
    'vnsg_org_templates',
    'vnsg_org_brandings'
  ];
BEGIN
  FOREACH v_t IN ARRAY v_strict_tenant_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS vnsg_rls_%I_isolation ON public.%I;', v_t, v_t);
    EXECUTE format(
      'CREATE POLICY vnsg_rls_%I_isolation ON public.%I
         USING (
           tenant_id = public.vnsg_current_tenant_uuid()
           OR (current_user = ''vnsg_app_role'' AND public.vnsg_current_tenant_uuid() IS NULL)
         )
         WITH CHECK (
           tenant_id = public.vnsg_current_tenant_uuid()
           OR (current_user = ''vnsg_app_role'' AND public.vnsg_current_tenant_uuid() IS NULL)
         );',
      v_t, v_t
    );
  END LOOP;
END $$;

-- Policy cho vnsg_tenants (chỉ đọc/sửa đúng tenant của phiên; cho phép vnsg_app_role khởi tạo & đăng nhập)
DROP POLICY IF EXISTS vnsg_rls_tenants_self ON public.vnsg_tenants;
CREATE POLICY vnsg_rls_tenants_self ON public.vnsg_tenants
  USING (
    id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  )
  WITH CHECK (
    id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  );

-- Policy cho vnsg_security_rules (Runtime chỉ đọc luật kích hoạt; chỉ SUPER_ADMIN / DIRECTOR được sửa)
DROP POLICY IF EXISTS vnsg_rls_security_rules_read ON public.vnsg_security_rules;
CREATE POLICY vnsg_rls_security_rules_read ON public.vnsg_security_rules
  FOR SELECT
  USING (is_enabled = true OR public.vnsg_current_actor_role() IN ('SUPER_ADMIN', 'DIRECTOR'));

DROP POLICY IF EXISTS vnsg_rls_security_rules_admin_write ON public.vnsg_security_rules;
CREATE POLICY vnsg_rls_security_rules_admin_write ON public.vnsg_security_rules
  FOR ALL
  USING (public.vnsg_current_actor_role() = 'SUPER_ADMIN')
  WITH CHECK (public.vnsg_current_actor_role() = 'SUPER_ADMIN');

-- Policy cho vnsg_security_events (chỉ cho phép ghi mới & đọc sự kiện của đúng Tenant)
DROP POLICY IF EXISTS vnsg_rls_security_events_tenant ON public.vnsg_security_events;
CREATE POLICY vnsg_rls_security_events_tenant ON public.vnsg_security_events
  FOR SELECT
  USING (
    public.vnsg_current_actor_role() = 'SUPER_ADMIN'
    OR tenant_id = public.vnsg_current_tenant_uuid()
  );

DROP POLICY IF EXISTS vnsg_rls_security_events_insert ON public.vnsg_security_events;
CREATE POLICY vnsg_rls_security_events_insert ON public.vnsg_security_events
  FOR INSERT
  WITH CHECK (tenant_id IS NULL OR tenant_id = public.vnsg_current_tenant_uuid());

-- Policy cho vnsg_leads (Form công khai được INSERT; chỉ SUPER_ADMIN/CS_ADMIN được đọc)
DROP POLICY IF EXISTS vnsg_rls_leads_public_insert ON public.vnsg_leads;
CREATE POLICY vnsg_rls_leads_public_insert ON public.vnsg_leads
  FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS vnsg_rls_leads_admin_select ON public.vnsg_leads;
CREATE POLICY vnsg_rls_leads_admin_select ON public.vnsg_leads
  FOR SELECT
  USING (public.vnsg_current_actor_role() IN ('SUPER_ADMIN', 'DIRECTOR', 'CS_ADMIN'));

-- Policy cho vnsg_knowledge_chunks (tách biệt tuyệt đối PUBLIC RAG và TENANT_ONLY KB)
DROP POLICY IF EXISTS vnsg_rls_knowledge_chunks_scope ON public.vnsg_knowledge_chunks;
CREATE POLICY vnsg_rls_knowledge_chunks_scope ON public.vnsg_knowledge_chunks
  USING (access_scope = 'PUBLIC' OR tenant_id = public.vnsg_current_tenant_uuid())
  WITH CHECK (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (access_scope = 'PUBLIC' AND tenant_id IS NULL AND public.vnsg_current_actor_role() = 'SUPER_ADMIN')
  );

-- Policy cho vnsg_seo_pages (chỉ trang PUBLISHED được đọc công khai)
DROP POLICY IF EXISTS vnsg_rls_seo_pages_public_read ON public.vnsg_seo_pages;
CREATE POLICY vnsg_rls_seo_pages_public_read ON public.vnsg_seo_pages
  FOR SELECT
  USING (status = 'PUBLISHED' OR public.vnsg_current_actor_role() = 'SUPER_ADMIN');

-- Policy cho vnsg_auth_otps (chỉ backend vnsg_app_role được thao tác OTP, chặn tuyệt đối truy cập công khai)
DROP POLICY IF EXISTS vnsg_rls_auth_otps_backend_only ON public.vnsg_auth_otps;
CREATE POLICY vnsg_rls_auth_otps_backend_only ON public.vnsg_auth_otps
  FOR ALL TO vnsg_app_role
  USING (true)
  WITH CHECK (true);

-- Policy cho vnsg_system_modules (đọc cấu hình phân hệ từ runtime; chỉ ROOT_ADMIN hoặc backend app role cập nhật)
DROP POLICY IF EXISTS vnsg_rls_system_modules_read ON public.vnsg_system_modules;
CREATE POLICY vnsg_rls_system_modules_read ON public.vnsg_system_modules
  FOR SELECT
  USING (
    is_enabled = true
    OR current_user = 'vnsg_app_role'
    OR public.vnsg_current_actor_role() = 'ROOT_ADMIN'
  );

DROP POLICY IF EXISTS vnsg_rls_system_modules_root_write ON public.vnsg_system_modules;
CREATE POLICY vnsg_rls_system_modules_root_write ON public.vnsg_system_modules
  FOR ALL
  USING (
    current_user = 'vnsg_app_role'
    OR public.vnsg_current_actor_role() = 'ROOT_ADMIN'
  )
  WITH CHECK (
    current_user = 'vnsg_app_role'
    OR public.vnsg_current_actor_role() = 'ROOT_ADMIN'
  );

-- Policy cho vnsg_asset_groups (5 nhóm lõi đọc chung & chỉ ROOT_ADMIN sửa/xóa; nhóm riêng cô lập theo tenant_id)
DROP POLICY IF EXISTS vnsg_rls_asset_groups_read ON public.vnsg_asset_groups;
CREATE POLICY vnsg_rls_asset_groups_read ON public.vnsg_asset_groups
  FOR SELECT
  USING (
    is_system_core = true
    OR tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  );

DROP POLICY IF EXISTS vnsg_rls_asset_groups_write ON public.vnsg_asset_groups;
CREATE POLICY vnsg_rls_asset_groups_write ON public.vnsg_asset_groups
  FOR ALL
  USING (
    (is_system_core = false AND tenant_id = public.vnsg_current_tenant_uuid())
    OR public.vnsg_current_actor_role() = 'ROOT_ADMIN'
    OR current_user = 'vnsg_app_role'
  )
  WITH CHECK (
    (is_system_core = false AND tenant_id = public.vnsg_current_tenant_uuid())
    OR public.vnsg_current_actor_role() = 'ROOT_ADMIN'
    OR current_user = 'vnsg_app_role'
  );

-- ============================================================================
-- 4. CỔNG TRA CỨU QR CÔNG KHAI TỐI THIỂU (PUBLIC QR LEAST-DATA VIEW)
-- Tuyệt đối ẩn concluded_value_vnd khi public_display_masked = true, ẩn TSSS & hồ sơ nội bộ
-- ============================================================================
CREATE OR REPLACE VIEW public.vnsg_public_certificate_verify_view AS
SELECT
  c.verification_code,
  c.certificate_number,
  c.qr_ed25519_signature,
  c.valuation_date,
  c.issued_at,
  c.valid_until,
  c.status,
  c.revoked_at,
  c.revocation_reason,
  c.public_display_masked,
  CASE
    WHEN c.public_display_masked = true THEN NULL
    ELSE c.concluded_value_vnd
  END AS public_concluded_value_vnd,
  CONCAT(LEFT(c.pdf_sha256, 12), '...', RIGHT(c.pdf_sha256, 8)) AS pdf_sha256_short,
  t.legal_name AS issuing_firm_name,
  t.tax_code AS issuing_firm_tax_code,
  t.mof_certificate_no,
  l.license_number AS appraiser_license_number
FROM public.vnsg_certificates c
JOIN public.vnsg_tenants t ON t.id = c.tenant_id
JOIN public.vnsg_appraiser_licenses l ON l.id = c.appraiser_license_id
WHERE c.status IN ('ISSUED', 'EXPIRED', 'REVOKED');

GRANT SELECT ON public.vnsg_public_certificate_verify_view TO vnsg_app_role;

-- ============================================================================
-- 5. KHÓA BẤT BIẾN WORM 10 NĂM (COMPLIANCE THÔNG TƯ 30/2024/TT-BTC)
-- Trigger vnsg_prevent_audit_tampering() chặn UPDATE/DELETE trên vnsg_audit_hash_chain
-- và bảo vệ mọi bản ghi vnsg_certificates đã phát hành (status = 'ISSUED')
-- ============================================================================
CREATE OR REPLACE FUNCTION public.vnsg_prevent_audit_tampering()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'vnsg_audit_hash_chain' THEN
    RAISE EXCEPTION 'VNSG_WORM_VIOLATION: Bảng vnsg_audit_hash_chain khóa bất biến 10 năm theo TT 30/2024/TT-BTC, cấm %', TG_OP;
  END IF;

  IF TG_TABLE_NAME = 'vnsg_certificates' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'VNSG_WORM_VIOLATION: Cấm xóa Chứng thư thẩm định giá trong thời hạn lưu trữ 10 năm (TT 30/2024/TT-BTC).';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'ISSUED' THEN
      -- Chỉ cho phép cập nhật trạng thái REVOKED/EXPIRED có lý do thu hồi; cấm tuyệt đối sửa nội dung chứng thư đã ký
      IF NEW.certificate_number IS DISTINCT FROM OLD.certificate_number
         OR NEW.verification_code IS DISTINCT FROM OLD.verification_code
         OR NEW.qr_ed25519_signature IS DISTINCT FROM OLD.qr_ed25519_signature
         OR NEW.valuation_date IS DISTINCT FROM OLD.valuation_date
         OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
         OR NEW.concluded_value_vnd IS DISTINCT FROM OLD.concluded_value_vnd
         OR NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key
         OR NEW.pdf_sha256 IS DISTINCT FROM OLD.pdf_sha256
         OR NEW.worm_retention_until IS DISTINCT FROM OLD.worm_retention_until
         OR NEW.digital_signature_hash IS DISTINCT FROM OLD.digital_signature_hash
      THEN
        RAISE EXCEPTION 'VNSG_WORM_VIOLATION: Cấm chỉnh sửa thông tin lõi của Chứng thư đã phát hành (status = ISSUED).';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS vnsg_trg_prevent_audit_tampering ON public.vnsg_audit_hash_chain;
CREATE TRIGGER vnsg_trg_prevent_audit_tampering
  BEFORE UPDATE OR DELETE ON public.vnsg_audit_hash_chain
  FOR EACH ROW
  EXECUTE FUNCTION public.vnsg_prevent_audit_tampering();

DROP TRIGGER IF EXISTS vnsg_trg_prevent_issued_cert_tampering ON public.vnsg_certificates;
CREATE TRIGGER vnsg_trg_prevent_issued_cert_tampering
  BEFORE UPDATE OR DELETE ON public.vnsg_certificates
  FOR EACH ROW
  EXECUTE FUNCTION public.vnsg_prevent_audit_tampering();

-- ============================================================================
-- 6. SUPABASE STORAGE PRIVATE BUCKETS & WORM 10-YEAR POLICIES
-- 3 Buckets bắt buộc Private 100%: truy cập duy nhất qua Signed URL (60–300 giây)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('vnsg-legal-docs', 'vnsg-legal-docs', false, 26214400, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
      ('vnsg-field-photos', 'vnsg-field-photos', false, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp']),
      ('vnsg-issued-certificates-worm', 'vnsg-issued-certificates-worm', false, 52428800, ARRAY['application/pdf', 'application/zip'])
    ON CONFLICT (id) DO UPDATE
      SET public = false,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    -- Chỉ cho phép đọc tệp thuộc đúng thư mục tenant_id/<...> (truy cập qua Signed URL 60-300s)
    EXECUTE 'DROP POLICY IF EXISTS vnsg_storage_tenant_read ON storage.objects;';
    EXECUTE 'CREATE POLICY vnsg_storage_tenant_read ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id IN (''vnsg-legal-docs'', ''vnsg-field-photos'', ''vnsg-issued-certificates-worm'')
        AND (storage.foldername(name))[1] = public.vnsg_current_tenant_uuid()::text
      );';

    -- Cho phép tải mới vào đúng thư mục tenant_id/<...>
    EXECUTE 'DROP POLICY IF EXISTS vnsg_storage_tenant_insert ON storage.objects;';
    EXECUTE 'CREATE POLICY vnsg_storage_tenant_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN (''vnsg-legal-docs'', ''vnsg-field-photos'', ''vnsg-issued-certificates-worm'')
        AND (storage.foldername(name))[1] = public.vnsg_current_tenant_uuid()::text
      );';

    -- WORM 10 NĂM: CẤM TUYỆT ĐỐI UPDATE (GHI ĐÈ) VÀ DELETE TRÊN vnsg-issued-certificates-worm
    EXECUTE 'DROP POLICY IF EXISTS vnsg_storage_worm_deny_update ON storage.objects;';
    EXECUTE 'CREATE POLICY vnsg_storage_worm_deny_update ON storage.objects
      AS RESTRICTIVE
      FOR UPDATE TO authenticated
      USING (bucket_id <> ''vnsg-issued-certificates-worm'');';

    EXECUTE 'DROP POLICY IF EXISTS vnsg_storage_worm_deny_delete ON storage.objects;';
    EXECUTE 'CREATE POLICY vnsg_storage_worm_deny_delete ON storage.objects
      AS RESTRICTIVE
      FOR DELETE TO authenticated
      USING (bucket_id <> ''vnsg-issued-certificates-worm'');';
  END IF;
END $$;

COMMIT;
