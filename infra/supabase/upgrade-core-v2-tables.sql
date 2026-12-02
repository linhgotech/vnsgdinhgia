-- ============================================================================
-- ĐỊNH GIÁ — Tự Động Toàn Trình: NÂNG CẤP 3 BẢNG CORE V2 + RLS + 5 NHÓM TÀI SẢN LÕI
-- 1. vnsg_org_templates   (Thư viện mẫu biểu riêng từng tổ chức theo bước & mục đích)
-- 2. vnsg_org_brandings   (Quản lý logo & học bố cục file Chứng thư chuẩn của tổ chức)
-- 3. vnsg_asset_groups    (5 Nhóm tài sản chuẩn hệ thống + Nhóm tài sản riêng tổ chức)
-- Chạy trực tiếp trên Supabase SQL Editor (Idempotent 100% — an toàn chạy lại)
-- ============================================================================

SET search_path TO public, extensions;

-- 1. vnsg_org_templates
CREATE TABLE IF NOT EXISTS public.vnsg_org_templates (
  id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  template_code VARCHAR(64) NOT NULL,
  template_name VARCHAR(255) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  file_content_base64 TEXT,
  asset_group_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  workflow_stages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  usage_purposes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ocr_mapping_fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by_user_id UUID,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT vnsg_org_templates_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS vnsg_org_templates_tenant_code_uq
  ON public.vnsg_org_templates(tenant_id, template_code);
CREATE INDEX IF NOT EXISTS vnsg_org_templates_tenant_active_idx
  ON public.vnsg_org_templates(tenant_id, is_active);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_org_templates_tenant_id_fkey') THEN
    ALTER TABLE public.vnsg_org_templates
      ADD CONSTRAINT vnsg_org_templates_tenant_id_fkey
      FOREIGN KEY (tenant_id) REFERENCES public.vnsg_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. vnsg_org_brandings
CREATE TABLE IF NOT EXISTS public.vnsg_org_brandings (
  id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  logo_data_url TEXT,
  logo_position VARCHAR(16) NOT NULL DEFAULT 'LEFT',
  primary_color_hex VARCHAR(16) NOT NULL DEFAULT '#1E3A8A',
  accent_color_hex VARCHAR(16) NOT NULL DEFAULT '#B8821F',
  header_title VARCHAR(255),
  header_subtitle VARCHAR(255),
  header_address_line VARCHAR(500),
  footer_left_text VARCHAR(255),
  footer_right_text VARCHAR(255),
  watermark_text VARCHAR(120),
  certificate_sample_file_name VARCHAR(255),
  certificate_sample_mime_type VARCHAR(120),
  learned_layout_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_user_id UUID,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT vnsg_org_brandings_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS vnsg_org_brandings_tenant_uq
  ON public.vnsg_org_brandings(tenant_id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_org_brandings_tenant_id_fkey') THEN
    ALTER TABLE public.vnsg_org_brandings
      ADD CONSTRAINT vnsg_org_brandings_tenant_id_fkey
      FOREIGN KEY (tenant_id) REFERENCES public.vnsg_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. vnsg_asset_groups
CREATE TABLE IF NOT EXISTS public.vnsg_asset_groups (
  id UUID NOT NULL,
  tenant_id UUID,
  code VARCHAR(48) NOT NULL,
  short_code VARCHAR(16) NOT NULL,
  name VARCHAR(200) NOT NULL,
  legal_ref VARCHAR(120) NOT NULL DEFAULT 'Thông tư 30–42/2024/TT-BTC',
  description TEXT NOT NULL,
  default_valuation_method VARCHAR(48) NOT NULL DEFAULT 'COMPARISON_RE_TT42',
  color_hex VARCHAR(16) NOT NULL DEFAULT '#2F6FED',
  is_system_core BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 50,
  created_by_user_id UUID,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT vnsg_asset_groups_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS vnsg_asset_groups_tenant_sort_idx
  ON public.vnsg_asset_groups(tenant_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS vnsg_asset_groups_code_core_idx
  ON public.vnsg_asset_groups(code, is_system_core);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_asset_groups_tenant_id_fkey') THEN
    ALTER TABLE public.vnsg_asset_groups
      ADD CONSTRAINT vnsg_asset_groups_tenant_id_fkey
      FOREIGN KEY (tenant_id) REFERENCES public.vnsg_tenants(id) ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Bật ENABLE & FORCE RLS + phân quyền vnsg_app_role
ALTER TABLE public.vnsg_org_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_org_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_org_brandings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_org_brandings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_asset_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_asset_groups FORCE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vnsg_app_role') THEN
    REVOKE ALL ON TABLE public.vnsg_org_templates FROM PUBLIC;
    REVOKE ALL ON TABLE public.vnsg_org_brandings FROM PUBLIC;
    REVOKE ALL ON TABLE public.vnsg_asset_groups FROM PUBLIC;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vnsg_org_templates TO vnsg_app_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vnsg_org_brandings TO vnsg_app_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vnsg_asset_groups TO vnsg_app_role;
  END IF;
END $$;

DROP POLICY IF EXISTS vnsg_rls_vnsg_org_templates_isolation ON public.vnsg_org_templates;
CREATE POLICY vnsg_rls_vnsg_org_templates_isolation ON public.vnsg_org_templates
  USING (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  )
  WITH CHECK (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  );

DROP POLICY IF EXISTS vnsg_rls_vnsg_org_brandings_isolation ON public.vnsg_org_brandings;
CREATE POLICY vnsg_rls_vnsg_org_brandings_isolation ON public.vnsg_org_brandings
  USING (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  )
  WITH CHECK (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  );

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

-- 5. Seed 5 Nhóm Tài sản chuẩn hệ thống (is_system_core = true — chỉ ROOT_ADMIN sửa/xóa)
INSERT INTO public.vnsg_asset_groups (
  id, tenant_id, code, short_code, name, legal_ref, description,
  default_valuation_method, color_hex, is_system_core, is_active, sort_order, created_at, updated_at
)
SELECT
  gen_random_uuid(), NULL, v.code, v.short_code, v.name, v.legal_ref, v.description,
  v.default_valuation_method, v.color_hex, true, true, v.sort_order, NOW(), NOW()
FROM (
  VALUES
    ('REAL_ESTATE', 'BĐS', 'Bất động sản', 'Thông tư 42/2024/TT-BTC', 'Đất ở, nhà phố, căn hộ, đất thương mại dịch vụ, bất động sản khu công nghiệp & dự án.', 'COMPARISON_RE_TT42', '#3B7BF8', 10),
    ('MACHINERY', 'MMTB', 'Máy móc thiết bị', 'Thông tư 32/2024/TT-BTC', 'Dây chuyền sản xuất, thiết bị CNC, máy công trình, hệ thống cơ điện và thiết bị y tế.', 'COST_REPLACEMENT_TT32', '#8B5CF6', 20),
    ('VEHICLE', 'PTVT', 'Phương tiện vận tải', 'Thông tư 32/2024/TT-BTC', 'Ô tô, xe tải chuyên dụng, tàu thủy, sà lan, đầu kéo và phương tiện vận chuyển thương mại.', 'COST_REPLACEMENT_TT32', '#0EA5E9', 30),
    ('ENTERPRISE', 'DN', 'Doanh nghiệp', 'Thông tư 36/2024/TT-BTC', 'Thẩm định giá trị doanh nghiệp, cổ phần, vốn góp, M&A theo DCF (FCFF/FCFE) & Tài sản.', 'DCF_NAV_ENTERPRISE_TT36', '#F59E0B', 40),
    ('INTANGIBLE', 'VH', 'Tài sản vô hình', 'Thông tư 37/2024/TT-BTC', 'Nhãn hiệu, bản quyền phần mềm, bằng sáng chế, quyền khai thác thương mại (Royalty Relief).', 'ROYALTY_INTANGIBLE_TT37', '#EC4899', 50)
) AS v(code, short_code, name, legal_ref, description, default_valuation_method, color_hex, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.vnsg_asset_groups g WHERE g.code = v.code AND g.is_system_core = true
);

SELECT code, short_code, name, is_system_core FROM public.vnsg_asset_groups ORDER BY sort_order ASC;
