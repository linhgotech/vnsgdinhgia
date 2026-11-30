#!/usr/bin/env node
/**
 * ============================================================================
 * ĐỊNH GIÁ — Tự Động Toàn Trình: Multi-Role RBAC + ROOT_ADMIN Supabase Seed Generator
 * ============================================================================
 * - Generates a 100% idempotent PostgreSQL script for Supabase SQL Editor that:
 *   1. Safely creates `vnsg_system_modules` & `vnsg_notifications` + RLS if missing
 *   2. Seeds default 8 system business modules
 *   3. Seeds Tenant `VNSG-DEFAULT`, 1 `ROOT_ADMIN` + 7 RBAC accounts (8 total)
 *   4. Seeds 2 active MOF Appraiser Licenses (NĐ 78/2024) & 2 realistic cases
 * - Uses Node's built-in `crypto.scryptSync` ($scrypt$N=16384,r=8,p=1$...) so
 *   hashes verify identically on BOTH Render Node 22 and local Node 24 runtimes!
 * - Zero hardcoded passwords are stored in Git.
 * ============================================================================
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseCliArgs(argv) {
  const args = { out: '', password: '', tenantCode: 'VNSG-DEFAULT', format: 'text' };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (token === '--password' && argv[i + 1]) {
      args.password = argv[++i];
    } else if (token === '--tenant' && argv[i + 1]) {
      args.tenantCode = argv[++i].toUpperCase();
    } else if (token === '--json') {
      args.format = 'json';
    }
  }
  return args;
}

function generateStrongInitialPassword(roleTag) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (const b of bytes) {
    suffix += alphabet[b % alphabet.length];
  }
  return `DinhGia#${roleTag}26!${suffix}`;
}

function hashScryptCompatible(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `$scrypt$N=16384,r=8,p=1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

function escapeSqlLiteral(val) {
  return String(val).replace(/'/g, "''");
}

const RBAC_USER_DEFINITIONS = [
  {
    key: 'root_admin',
    roleTag: 'Root',
    role: 'ROOT_ADMIN',
    roleVi: 'Quản trị Tối cao (Root Admin)',
    email: 'root.dinhgia@gmail.com',
    fullName: 'Root Admin Hệ thống ĐỊNH GIÁ',
    scopeVi:
      'TOÀN QUYỀN CAO NHẤT: Thêm/Sửa/Xóa/Vô hiệu hóa Phân hệ, Nhật ký Audit Log, Kiến trúc Lõi & Quản trị toàn bộ User',
  },
  {
    key: 'super_admin',
    roleTag: 'Admin',
    role: 'SUPER_ADMIN',
    roleVi: 'Quản trị Hệ thống Cấp cao',
    email: 'admin.dinhgia@gmail.com',
    fullName: 'Quản trị Hệ thống ĐỊNH GIÁ',
    scopeVi: 'Xem toàn bộ tổ chức, thành viên, hồ sơ từng tổ chức & Vô hiệu hóa (không có quyền xóa)',
  },
  {
    key: 'director',
    roleTag: 'GiamDoc',
    role: 'DIRECTOR',
    roleVi: 'Giám đốc Doanh nghiệp TĐG',
    email: 'giamdoc.dinhgia@gmail.com',
    fullName: 'Nguyễn Hoàng Minh (Giám đốc TĐG)',
    scopeVi: 'Chủ DN: Tạo nhân sự thuộc tổ chức, Ký số Tầng 3, Phát hành Chứng thư QR & Vô hiệu hóa User',
  },
  {
    key: 'deputy_director',
    roleTag: 'PhoGiamDoc',
    role: 'DEPUTY_DIRECTOR',
    roleVi: 'Phó Giám đốc Doanh nghiệp TĐG',
    email: 'phogiamdoc.dinhgia@gmail.com',
    fullName: 'Phạm Hoàng Nam (Phó Giám đốc TĐG)',
    scopeVi: 'Ban Giám đốc: Tạo nhân sự thuộc tổ chức, Điều hành hồ sơ 7 giai đoạn & Ký số Chứng thư',
  },
  {
    key: 'licensed_appraiser',
    roleTag: 'TDV',
    role: 'LICENSED_APPRAISER',
    roleVi: 'Thẩm định viên về giá (Thẻ BTC)',
    email: 'tdv.dinhgia@gmail.com',
    fullName: 'Trần Quốc Bảo (Thẻ TĐV XIII18.2026)',
    scopeVi: 'Kiểm soát chuyên môn, Chốt giá Decimal 4 phương pháp & Đồng ký Chứng thư NĐ 78',
  },
  {
    key: 'qc_manager',
    roleTag: 'QAQC',
    role: 'QC_MANAGER',
    roleVi: 'Trưởng phòng QA/QC',
    email: 'qa.dinhgia@gmail.com',
    fullName: 'Lê Thị Thanh Hà (Trưởng phòng QA/QC)',
    scopeVi: 'Soát xét Tầng 2 độc lập (SoD), Rà soát TSSS TT 31 & Trả lại hồ sơ chưa đạt',
  },
  {
    key: 'appraiser_staff',
    roleTag: 'ChuyenVien',
    role: 'APPRAISER_STAFF',
    roleVi: 'Chuyên viên Thẩm định & Khảo sát',
    email: 'chuyenvien.dinhgia@gmail.com',
    fullName: 'Phạm Đức Anh (Chuyên viên Thẩm định)',
    scopeVi: 'Duyệt Checklist OCR, Khảo sát Hiện trường Offline PWA, TSSS GIS & Lập bảng tính',
  },
  {
    key: 'cs_admin',
    roleTag: 'DieuPhoi',
    role: 'CS_ADMIN',
    roleVi: 'Điều phối & Tiếp nhận Hồ sơ (CS)',
    email: 'dieuphoi.dinhgia@gmail.com',
    fullName: 'Võ Minh Thư (Điều phối CS)',
    scopeVi: 'Khởi tạo Hồ sơ Stage 1 ≤ 30 phút, Quét Xung đột Lợi ích & Đôn đốc Checklist',
  },
  {
    key: 'client_bank',
    roleTag: 'NganHang',
    role: 'CLIENT_BANK',
    roleVi: 'Đối tác Ngân hàng / Khách hàng',
    email: 'nganhang.dinhgia@gmail.com',
    fullName: 'Đối tác Vietcombank CN TP.HCM',
    scopeVi: 'Gửi yêu cầu thẩm định, Theo dõi tiến độ SLA 7 bước & Tra cứu Chứng thư QR',
  },
];

function buildSeedSql(tenantCode, seededAccounts) {
  const userUpserts = seededAccounts
    .map(
      (u) => `
  -- [${u.role}] ${u.roleVi}
  INSERT INTO public.vnsg_users (
    id, tenant_id, email, full_name, role, password_hash,
    mfa_enabled, is_active, created_at, updated_at
  )
  VALUES (
    gen_random_uuid(),
    v_tenant_id,
    '${escapeSqlLiteral(u.email)}',
    '${escapeSqlLiteral(u.fullName)}',
    '${escapeSqlLiteral(u.role)}',
    '${escapeSqlLiteral(u.passwordHash)}',
    FALSE,
    TRUE,
    NOW(),
    NOW()
  )
  ON CONFLICT (tenant_id, email) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    password_hash = EXCLUDED.password_hash,
    is_active = TRUE,
    refresh_token_family_hash = NULL,
    updated_at = NOW()
  RETURNING id INTO v_${u.key}_id;`,
    )
    .join('\n');

  return `-- ============================================================================
-- ĐỊNH GIÁ — Tự Động Toàn Trình: NÂNG CẤP 2 BẢNG MỚI + SEED ROOT_ADMIN & 7 CẤP USER
-- Chạy trực tiếp trên Supabase SQL Editor (Idempotent 100% — an toàn chạy lại)
-- Tương thích 100% Node 22 (Render) & Node 24 (Local) nhờ chuẩn $scrypt$
-- Generated at: ${new Date().toISOString()}
-- ============================================================================

SET search_path TO public, extensions;

-- 0. Đảm bảo 2 bảng mới (vnsg_system_modules & vnsg_notifications) + RLS đã sẵn sàng
CREATE TABLE IF NOT EXISTS public.vnsg_system_modules (
  id UUID NOT NULL,
  module_code VARCHAR(64) NOT NULL,
  module_name VARCHAR(200) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'CORE_VALUATION',
  route_path VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  is_core BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by_user_id UUID,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL,
  CONSTRAINT vnsg_system_modules_pkey PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS vnsg_system_modules_module_code_key
  ON public.vnsg_system_modules(module_code);
CREATE INDEX IF NOT EXISTS vnsg_system_modules_cat_idx
  ON public.vnsg_system_modules(category, is_enabled, sort_order);

CREATE TABLE IF NOT EXISTS public.vnsg_notifications (
  id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  recipient_user_id UUID NOT NULL,
  actor_user_id UUID,
  case_id UUID,
  category VARCHAR(40) NOT NULL DEFAULT 'WORKFLOW',
  severity VARCHAR(24) NOT NULL DEFAULT 'ACTION_REQUIRED',
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  target_url VARCHAR(500) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMP(3),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT vnsg_notifications_pkey PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS vnsg_notifications_inbox_idx
  ON public.vnsg_notifications(tenant_id, recipient_user_id, is_read, created_at);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vnsg_notifications_tenant_id_fkey') THEN
    ALTER TABLE public.vnsg_notifications
      ADD CONSTRAINT vnsg_notifications_tenant_id_fkey
      FOREIGN KEY (tenant_id) REFERENCES public.vnsg_tenants(id) ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE public.vnsg_system_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_system_modules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vnsg_notifications FORCE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vnsg_app_role') THEN
    REVOKE ALL ON TABLE public.vnsg_system_modules FROM PUBLIC;
    REVOKE ALL ON TABLE public.vnsg_notifications FROM PUBLIC;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vnsg_system_modules TO vnsg_app_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vnsg_notifications TO vnsg_app_role;
  END IF;
END $$;

DROP POLICY IF EXISTS vnsg_rls_system_modules_read ON public.vnsg_system_modules;
CREATE POLICY vnsg_rls_system_modules_read ON public.vnsg_system_modules
  FOR SELECT
  USING (is_enabled = true OR current_user = 'vnsg_app_role');

DROP POLICY IF EXISTS vnsg_rls_system_modules_root_write ON public.vnsg_system_modules;
CREATE POLICY vnsg_rls_system_modules_root_write ON public.vnsg_system_modules
  FOR ALL
  USING (current_user = 'vnsg_app_role')
  WITH CHECK (current_user = 'vnsg_app_role');

DROP POLICY IF EXISTS vnsg_rls_vnsg_notifications_isolation ON public.vnsg_notifications;
CREATE POLICY vnsg_rls_vnsg_notifications_isolation ON public.vnsg_notifications
  USING (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  )
  WITH CHECK (
    tenant_id = public.vnsg_current_tenant_uuid()
    OR (current_user = 'vnsg_app_role' AND public.vnsg_current_tenant_uuid() IS NULL)
  );

-- Seed 8 Phân hệ Nghiệp vụ mặc định
INSERT INTO public.vnsg_system_modules (id, module_code, module_name, category, route_path, description, is_enabled, is_core, sort_order, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'MOD_DASHBOARD', 'Tổng quan Điều hành & SLA', 'CORE_VALUATION', '/dashboard', 'Bảng điều khiển chỉ số KPI, biểu đồ 7 giai đoạn, 5 nhóm tài sản và hộp thư điểm nghẽn SLA.', true, true, 10, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CASES_7STAGE', 'Hồ sơ Thẩm định 7 Giai đoạn', 'CORE_VALUATION', '/cases', 'Quản lý toàn trình từ Stage 1 tiếp nhận XĐLI đến Stage 7 lưu trữ WORM 10 năm.', true, true, 20, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_FIELD_PWA', 'Khảo sát Hiện trường Offline PWA', 'CORE_VALUATION', '/survey', 'Check-in GPS thực tế, đóng dấu Watermark SHA-256 ảnh hiện trường và chữ ký dẫn khảo sát.', true, false, 30, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_COMP_GIS', 'Kho Tài sản So sánh & Bản đồ GIS', 'CORE_VALUATION', '/comparables', 'Truy vấn bán kính PostGIS và quản lý chứng cứ tối thiểu 03 TSSS chuẩn TT 31/2024.', true, false, 40, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CALC_DECIMAL', 'Bảng tính No-Excel 4 Phương pháp Decimal', 'CORE_VALUATION', '/cases', 'Động cơ tính giá chính xác tuyệt đối theo TT 32, 36, 37, 42/2024 và cảnh báo ngưỡng tự động.', true, true, 50, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_CERT_GOVERNANCE', 'Chứng thư WORM, Pháp chế & Nhân sự', 'GOVERNANCE', '/certificates', 'Ký số Chứng thư QR Ed25519, Thẻ TĐV NĐ 78, Danh sách XĐLI Luật Giá 16/2023 và Phân quyền User.', true, true, 60, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_QR_VERIFY', 'Cổng Tra cứu QR Chứng thư Công khai', 'PUBLIC_PORTAL', '/verify', 'Xác thực chữ ký số Ed25519 Chứng thư thẩm định giá trong 3 giây cho Ngân hàng & Đối tác.', true, false, 70, NOW(), NOW()),
  (gen_random_uuid(), 'MOD_FAQ_PORTAL', 'Cổng Câu hỏi Thường gặp (FAQ)', 'PUBLIC_PORTAL', '/faq', 'Giải đáp chuẩn mực pháp lý và hướng dẫn sử dụng hệ thống cho người dùng.', true, false, 80, NOW(), NOW())
ON CONFLICT (module_code) DO NOTHING;

DO $$
DECLARE
  v_tenant_id uuid;
  v_root_admin_id uuid;
  v_super_admin_id uuid;
  v_director_id uuid;
  v_deputy_director_id uuid;
  v_licensed_appraiser_id uuid;
  v_qc_manager_id uuid;
  v_appraiser_staff_id uuid;
  v_cs_admin_id uuid;
  v_client_bank_id uuid;
  v_case1_id uuid;
  v_case2_id uuid;
  v_comp_count int;
BEGIN
  -- 1. Khởi tạo / cập nhật Doanh nghiệp mặc định (${escapeSqlLiteral(tenantCode)})
  SELECT id INTO v_tenant_id
  FROM public.vnsg_tenants
  WHERE code = '${escapeSqlLiteral(tenantCode)}'
  LIMIT 1;

  IF v_tenant_id IS NULL THEN
    INSERT INTO public.vnsg_tenants (
      id, code, legal_name, tax_code, mof_certificate_no,
      plan_tier, trial_credits_remaining, certificate_sequence,
      is_active, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(),
      '${escapeSqlLiteral(tenantCode)}',
      'Công ty TNHH Thẩm định giá ĐỊNH GIÁ Tự Động Toàn Trình',
      '0318889999',
      '268/TĐG-BTC',
      'ENTERPRISE',
      9999,
      0,
      TRUE,
      NOW(),
      NOW()
    )
    ON CONFLICT (code) DO UPDATE SET
      legal_name = EXCLUDED.legal_name,
      plan_tier = 'ENTERPRISE',
      is_active = TRUE,
      updated_at = NOW()
    RETURNING id INTO v_tenant_id;
  END IF;

  -- 2. Khởi tạo ROOT_ADMIN + 7 cấp Tài khoản phân quyền (8 tài khoản)
${userUpserts}

  -- 3. Cấp 02 Thẻ Thẩm định viên hành nghề còn hiệu lực (NĐ 78/2024/NĐ-CP)
  INSERT INTO public.vnsg_appraiser_licenses (
    id, tenant_id, user_id, license_number, mof_registration_year,
    issued_date, valid_from, valid_to, status, created_at, updated_at
  )
  VALUES
    (
      gen_random_uuid(), v_tenant_id, v_licensed_appraiser_id,
      'XIII18.2026', 2026, DATE '2024-01-15', DATE '2026-01-01', DATE '2028-12-31',
      'ACTIVE', NOW(), NOW()
    ),
    (
      gen_random_uuid(), v_tenant_id, v_director_id,
      'XIII18.2027', 2026, DATE '2023-06-20', DATE '2026-01-01', DATE '2028-12-31',
      'ACTIVE', NOW(), NOW()
    )
  ON CONFLICT (tenant_id, license_number) DO UPDATE SET
    status = 'ACTIVE',
    valid_to = EXCLUDED.valid_to,
    updated_at = NOW();

  -- 4. Khởi tạo 02 Hồ sơ Thẩm định mẫu để kiểm thử toàn trình 7 Giai đoạn
  INSERT INTO public.vnsg_valuation_cases (
    id, tenant_id, case_code, asset_class, asset_name, valuation_purpose,
    valuation_date, current_stage, sla_deadline_at, client_name,
    client_identifier_enc, conflict_check_passed, conflict_checked_at,
    created_by_user_id, assigned_appraiser_id, created_at, updated_at
  )
  VALUES
    (
      gen_random_uuid(), v_tenant_id, 'VNSG-2026-0001', 'REAL_ESTATE',
      'Nhà phố thương mại 82m2 mặt tiền Nguyễn Thị Minh Khai, Quận 1, TP.HCM',
      'Thế chấp vay vốn Ngân hàng',
      NOW(), 'STAGE_5_CALCULATION_AUTODOC', NOW() + INTERVAL '48 hours',
      'Công ty Cổ phần Thương mại Sài Gòn Minh Phát',
      'SEED_MASKED_MST_0312000111', TRUE, NOW(),
      v_cs_admin_id, v_appraiser_staff_id, NOW(), NOW()
    ),
    (
      gen_random_uuid(), v_tenant_id, 'VNSG-2026-0002', 'MACHINERY',
      'Dây chuyền phay CNC 5 trục tự động hóa KCN VSIP I, Bình Dương',
      'Mua bán chuyển nhượng & Góp vốn doanh nghiệp',
      NOW(), 'STAGE_2_CHECKLIST_OCR', NOW() + INTERVAL '72 hours',
      'Công ty TNHH Cơ khí Chính xác Đại Nam',
      'SEED_MASKED_MST_3702555888', TRUE, NOW(),
      v_cs_admin_id, v_appraiser_staff_id, NOW(), NOW()
    )
  ON CONFLICT (tenant_id, case_code) DO NOTHING;

  SELECT id INTO v_case1_id
  FROM public.vnsg_valuation_cases
  WHERE tenant_id = v_tenant_id AND case_code = 'VNSG-2026-0001'
  LIMIT 1;

  SELECT id INTO v_case2_id
  FROM public.vnsg_valuation_cases
  WHERE tenant_id = v_tenant_id AND case_code = 'VNSG-2026-0002'
  LIMIT 1;

  IF v_case1_id IS NOT NULL THEN
    INSERT INTO public.vnsg_asset_profiles (
      id, tenant_id, case_id, asset_class, address_full, location,
      extracted_fields_json, field_confidence_json, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), v_tenant_id, v_case1_id, 'REAL_ESTATE',
      '142 Nguyễn Thị Minh Khai, Phường Võ Thị Sáu, Quận 3, TP.HCM',
      ST_SetSRID(ST_MakePoint(106.6917, 10.7769), 4326)::geography,
      '{"landAreaM2": 82, "floorAreaM2": 328, "legalStatus": "Sổ hồng riêng hoàn công đủ"}'::jsonb,
      '{"landAreaM2": 0.98, "legalStatus": 0.99}'::jsonb,
      NOW(), NOW()
    )
    ON CONFLICT (case_id) DO NOTHING;

    INSERT INTO public.vnsg_case_checklist_items (
      id, tenant_id, case_id, item_code, item_name, is_mandatory,
      allow_director_waiver, status, verified_at, created_at, updated_at
    )
    VALUES
      (gen_random_uuid(), v_tenant_id, v_case1_id, 'RE_GCN_QSDD', 'Giấy chứng nhận QSDĐ & QSHNƠ (Sổ hồng)', TRUE, FALSE, 'VERIFIED', NOW(), NOW(), NOW()),
      (gen_random_uuid(), v_tenant_id, v_case1_id, 'RE_QH_1_500', 'Thông tin Quy hoạch / Chỉ giới đường đỏ', TRUE, TRUE, 'VERIFIED', NOW(), NOW(), NOW()),
      (gen_random_uuid(), v_tenant_id, v_case1_id, 'RE_GPXD_HOANCONG', 'Giấy phép xây dựng & Bản vẽ hoàn công', TRUE, TRUE, 'VERIFIED', NOW(), NOW(), NOW())
    ON CONFLICT (case_id, item_code) DO NOTHING;

    SELECT COUNT(*) INTO v_comp_count
    FROM public.vnsg_comparable_assets
    WHERE tenant_id = v_tenant_id AND case_id = v_case1_id;

    IF v_comp_count = 0 THEN
      INSERT INTO public.vnsg_comparable_assets (
        id, tenant_id, case_id, asset_class, title, address_text,
        latitude, longitude, location, transaction_price_vnd, area_or_unit,
        unit_price_vnd, source_type, evidence_survey_note, evidence_verified,
        adjustments_json, is_outlier, is_flywheel_pool, contact_verified_at, created_at
      )
      VALUES
        (
          gen_random_uuid(), v_tenant_id, v_case1_id, 'REAL_ESTATE',
          'TSSS-01: Nhà phố mặt tiền Nguyễn Thị Minh Khai (cách 180m)',
          '168 Nguyễn Thị Minh Khai, Quận 3, TP.HCM',
          10.7778, 106.6929, ST_SetSRID(ST_MakePoint(106.6929, 10.7778), 4326)::geography,
          25500000000.0000, 80.0000, 318750000.0000, 'NOTARY_RECORD',
          'Đã đối chiếu giao dịch thực tế và xác minh trực tiếp môi giới khu vực Q.1-Q.3.',
          TRUE, '[]'::jsonb, FALSE, TRUE, NOW(), NOW()
        ),
        (
          gen_random_uuid(), v_tenant_id, v_case1_id, 'REAL_ESTATE',
          'TSSS-02: Nhà phố thương mại Võ Văn Tần (cách 350m)',
          '95 Võ Văn Tần, Quận 3, TP.HCM',
          10.7751, 106.6901, ST_SetSRID(ST_MakePoint(106.6901, 10.7751), 4326)::geography,
          27900000000.0000, 90.0000, 310000000.0000, 'DIRECT_SURVEY',
          'Khảo sát hiện trường ngày giao dịch, sổ hồng chính chủ, kết cấu 1 trệt 3 lầu.',
          TRUE, '[]'::jsonb, FALSE, TRUE, NOW(), NOW()
        ),
        (
          gen_random_uuid(), v_tenant_id, v_case1_id, 'REAL_ESTATE',
          'TSSS-03: Nhà mặt tiền Cách Mạng Tháng 8 (cách 480m)',
          '210 Cách Mạng Tháng 8, Quận 3, TP.HCM',
          10.7745, 106.6878, ST_SetSRID(ST_MakePoint(106.6878, 10.7745), 4326)::geography,
          23400000000.0000, 78.0000, 300000000.0000, 'LISTING_PORTAL',
          'Đã gọi điện xác minh giá chào chốt sau thương lượng 3% theo TT 31/2024/TT-BTC.',
          TRUE, '[]'::jsonb, FALSE, TRUE, NOW(), NOW()
        );
    END IF;
  END IF;

  IF v_case2_id IS NOT NULL THEN
    INSERT INTO public.vnsg_case_checklist_items (
      id, tenant_id, case_id, item_code, item_name, is_mandatory,
      allow_director_waiver, status, created_at, updated_at
    )
    VALUES
      (gen_random_uuid(), v_tenant_id, v_case2_id, 'MM_INVOICE_CO_CQ', 'Hóa đơn GTGT & Chứng nhận xuất xứ CO/CQ', TRUE, FALSE, 'SUBMITTED', NOW(), NOW()),
      (gen_random_uuid(), v_tenant_id, v_case2_id, 'MM_CUSTOMS_DECL', 'Tờ khai Hải quan nhập khẩu thiết bị', TRUE, TRUE, 'PENDING', NOW(), NOW()),
      (gen_random_uuid(), v_tenant_id, v_case2_id, 'MM_TECH_CATALOG', 'Catalogue thông số kỹ thuật & Nhật ký bảo trì', TRUE, TRUE, 'PENDING', NOW(), NOW())
    ON CONFLICT (case_id, item_code) DO NOTHING;
  END IF;
END $$;

-- Kiểm tra kết quả ROOT_ADMIN + 7 cấp tài khoản RBAC vừa khởi tạo:
SELECT
  u.role AS "Vai trò phân quyền",
  u.email AS "Gmail Đăng nhập",
  u.full_name AS "Họ và tên",
  u.is_active AS "Hoạt động",
  t.code AS "Mã tổ chức"
FROM public.vnsg_users u
JOIN public.vnsg_tenants t ON t.id = u.tenant_id
WHERE t.code = '${escapeSqlLiteral(tenantCode)}'
ORDER BY CASE u.role
  WHEN 'ROOT_ADMIN' THEN 0
  WHEN 'SUPER_ADMIN' THEN 1
  WHEN 'DIRECTOR' THEN 2
  WHEN 'DEPUTY_DIRECTOR' THEN 3
  WHEN 'LICENSED_APPRAISER' THEN 4
  WHEN 'QC_MANAGER' THEN 5
  WHEN 'APPRAISER_STAFF' THEN 6
  WHEN 'CS_ADMIN' THEN 7
  WHEN 'CLIENT_BANK' THEN 8
  ELSE 99
END;
`;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const sharedPassword = args.password || process.env.SEED_DEFAULT_PASSWORD || '';

  const accounts = RBAC_USER_DEFINITIONS.map((def) => {
    const plainPassword = sharedPassword || generateStrongInitialPassword(def.roleTag);
    return {
      ...def,
      plainPassword,
      passwordHash: hashScryptCompatible(plainPassword),
    };
  });

  const sql = buildSeedSql(args.tenantCode, accounts);

  if (args.out) {
    const resolved = path.resolve(args.out);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, sql, 'utf8');
  }

  if (args.format === 'json') {
    process.stdout.write(
      JSON.stringify(
        {
          tenantCode: args.tenantCode,
          outFile: args.out ? path.resolve(args.out) : null,
          accounts: accounts.map((a) => ({
            role: a.role,
            roleVi: a.roleVi,
            email: a.email,
            fullName: a.fullName,
            initialPassword: a.plainPassword,
            scopeVi: a.scopeVi,
          })),
        },
        null,
        2,
      ) + '\n',
    );
    return;
  }

  process.stdout.write(
    `Generated Supabase RBAC Seed SQL for tenant ${args.tenantCode} (${accounts.length} accounts).\n`,
  );
  if (args.out) {
    process.stdout.write(`SQL written to: ${path.resolve(args.out)}\n\n`);
  }
  for (const a of accounts) {
    process.stdout.write(`${a.role.padEnd(20)} | ${a.email.padEnd(28)} | ${a.plainPassword}\n`);
  }
}

main();
