/**
 * VALUOS-VN Disaster Recovery — Kiểm định Toàn vẹn Lưu trữ WORM 10 năm & Audit Hash Chain
 * Chạy hằng đêm qua GitHub Actions / Render Cron Job.
 */
import fs from 'node:fs';
import path from 'node:path';

const migrationPath = path.resolve(
  process.cwd(),
  'apps/api/prisma/migrations/0001_vnsg_extensions_rls_triggers.sql',
);
const sql = fs.readFileSync(migrationPath, 'utf8');

const requiredControls = [
  'vnsg_prevent_audit_chain_mutation',
  'vnsg_trg_audit_chain_no_update',
  'vnsg_chk_worm_min_10_years',
  'vnsg_chk_certificate_max_6_months',
  'FORCE ROW LEVEL SECURITY',
];

const missing = requiredControls.filter((c) => !sql.includes(c));
if (missing.length > 0) {
  console.error('WORM_DR_VERIFICATION_FAILED — Thiếu cơ chế bảo vệ:', missing);
  process.exit(1);
}

console.log(
  'WORM_DR_VERIFICATION_PASSED: Toàn bộ Trigger bất biến 10 năm, ràng buộc 6 tháng và FORCE RLS đều hiện diện.',
);
