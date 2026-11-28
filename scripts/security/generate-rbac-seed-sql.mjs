#!/usr/bin/env node
/**
 * ============================================================================
 * ĐỊNH GIÁ — Toàn Trình: Multi-Role RBAC Supabase SQL Seed Generator
 * ============================================================================
 * - Generates a 100% idempotent PostgreSQL seed script for Supabase SQL Editor
 *   creating Tenant `VNSG-DEFAULT`, ALL 7 RBAC accounts, 2 active MOF Appraiser
 *   Licenses (NĐ 78/2024/NĐ-CP), and 2 realistic sample valuation cases.
 * - Uses Node's built-in `crypto.scryptSync` ($scrypt$N=16384,r=8,p=1$...) so
 *   hashes verify identically on BOTH Render Node 22 and local Node 24 runtimes!
 * - Zero hardcoded passwords are stored in Git. Passwords are randomly generated
 *   per run (or supplied via `--password <pw>` / `SEED_DEFAULT_PASSWORD` env).
 *
 * Usage:
 *   node scripts/security/generate-rbac-seed-sql.mjs --out /path/to/seed.sql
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
    key: 'super_admin',
    roleTag: 'Admin',
    role: 'SUPER_ADMIN',
    roleVi: 'Quản trị Hệ thống Cấp cao',
    email: 'admin.dinhgia@gmail.com',
    fullName: 'Quản trị Hệ thống ĐỊNH GIÁ',
    scopeVi: 'Toàn quyền hệ thống, Quản lý User 7 cấp, VNSG-Shield, Đa tổ chức & Kiểm toán',
  },
  {
    key: 'director',
    roleTag: 'GiamDoc',
    role: 'DIRECTOR',
    roleVi: 'Giám đốc Doanh nghiệp TĐG',
    email: 'giamdoc.dinhgia@gmail.com',
    fullName: 'Nguyễn Hoàng Minh (Giám đốc TĐG)',
    scopeVi: 'Ký số Tầng 3, Phát hành Chứng thư QR, Miễn trừ tài liệu, Quản lý Nhân sự & Pháp chế',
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
-- ĐỊNH GIÁ — Toàn Trình: SEED 7 CẤP TÀI KHOẢN RBAC + THẺ TĐV + HỒ SƠ MẪU
-- Chạy trực tiếp trên Supabase SQL Editor (Idempotent — an toàn chạy lại)
-- Tương thích 100% Node 22 (Render) & Node 24 (Local) nhờ chuẩn $scrypt$
-- Generated at: ${new Date().toISOString()}
-- ============================================================================

SET search_path TO public, extensions;

DO $$
DECLARE
  v_tenant_id uuid;
  v_super_admin_id uuid;
  v_director_id uuid;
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
      'Công ty TNHH Thẩm định giá ĐỊNH GIÁ Toàn Trình',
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

  -- 2. Khởi tạo đầy đủ 7 cấp Tài khoản phân quyền RBAC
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

  -- 4. Khởi tạo 02 Hồ sơ Thẩm định mẫu để kiểm thử quy trình 7 Giai đoạn ngay lập tức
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

-- Kiểm tra kết quả 7 cấp tài khoản RBAC vừa khởi tạo:
SELECT
  u.role AS "Vai trò RBAC",
  u.email AS "Gmail Đăng nhập",
  u.full_name AS "Họ và tên",
  u.is_active AS "Hoạt động",
  t.code AS "Mã tổ chức"
FROM public.vnsg_users u
JOIN public.vnsg_tenants t ON t.id = u.tenant_id
WHERE t.code = '${escapeSqlLiteral(tenantCode)}'
ORDER BY CASE u.role
  WHEN 'SUPER_ADMIN' THEN 1
  WHEN 'DIRECTOR' THEN 2
  WHEN 'LICENSED_APPRAISER' THEN 3
  WHEN 'QC_MANAGER' THEN 4
  WHEN 'APPRAISER_STAFF' THEN 5
  WHEN 'CS_ADMIN' THEN 6
  WHEN 'CLIENT_BANK' THEN 7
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
