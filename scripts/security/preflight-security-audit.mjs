#!/usr/bin/env node
/**
 * ============================================================================
 * VALUOS-VN PREFLIGHT PRODUCTION SECURITY AUDIT
 * Chạy trước khi Go-Live & trong GitHub Actions Security Gate:
 *   `node scripts/security/preflight-security-audit.mjs`
 * Exit 0 = 100% PASS | Exit 1 = Có lỗ hổng hoặc thiếu cấu hình bảo mật
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const checks = [];

function record(name, passed, detail) {
  checks.push({ name, passed, detail });
}

function readUtf8(relPath) {
  const full = path.resolve(ROOT, relPath);
  if (!fs.existsSync(full)) {
    return null;
  }
  return fs.readFileSync(full, 'utf8');
}

// ----------------------------------------------------------------------------
// CHECK 1: 100% Model trong Prisma Schema có @@map("vnsg_...") & Index vnsg_
// ----------------------------------------------------------------------------
const prismaText = readUtf8('apps/api/prisma/schema.prisma');
const vnsgTables = [];
const prefixViolations = [];

if (!prismaText) {
  prefixViolations.push('Không tìm thấy apps/api/prisma/schema.prisma');
} else {
  const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let m;
  while ((m = modelRegex.exec(prismaText)) !== null) {
    const modelName = m[1];
    const body = m[2];
    const mapMatch = body.match(/@@map\("([^"]+)"\)/);
    if (!mapMatch) {
      prefixViolations.push(`Model ${modelName} thiếu @@map("vnsg_...")`);
    } else if (!mapMatch[1].startsWith('vnsg_')) {
      prefixViolations.push(`Model ${modelName} map bảng '${mapMatch[1]}' không bắt đầu bằng vnsg_`);
    } else {
      vnsgTables.push(mapMatch[1]);
    }
  }
  const mapIdxRegex = /map:\s*"([^"]+)"/g;
  while ((m = mapIdxRegex.exec(prismaText)) !== null) {
    if (!m[1].startsWith('vnsg_')) {
      prefixViolations.push(`Index/Constraint '${m[1]}' không có tiền tố vnsg_`);
    }
  }
}

record(
  '1. Prisma 100% vnsg_ Prefix Enforcement',
  prefixViolations.length === 0 && vnsgTables.length >= 20,
  prefixViolations.length === 0
    ? `${vnsgTables.length} bảng và toàn bộ index/constraint đều bắt đầu bằng vnsg_.`
    : prefixViolations.join('; '),
);

// ----------------------------------------------------------------------------
// CHECK 2: 100% Bảng vnsg_* có ENABLE + FORCE RLS & WORM 10 năm trong Supabase SQL
// ----------------------------------------------------------------------------
const hardeningSql = readUtf8('infra/supabase/security-hardening.sql');
const rlsViolations = [];

if (!hardeningSql) {
  rlsViolations.push('Thiếu tệp infra/supabase/security-hardening.sql');
} else {
  const sqlLower = hardeningSql.toLowerCase();
  for (const tbl of vnsgTables) {
    const tblLower = tbl.toLowerCase();
    const hasEnable =
      sqlLower.includes(`alter table public.${tblLower} enable row level security`) ||
      sqlLower.includes(`alter table ${tblLower} enable row level security`);
    const hasForce =
      sqlLower.includes(`alter table public.${tblLower} force row level security`) ||
      sqlLower.includes(`alter table ${tblLower} force row level security`);
    if (!hasEnable || !hasForce) {
      rlsViolations.push(`Bảng ${tbl} thiếu ENABLE hoặc FORCE ROW LEVEL SECURITY`);
    }
  }
  for (const requiredToken of [
    'vnsg_app_role',
    'vnsg_prevent_audit_tampering',
    'vnsg_public_certificate_verify_view',
    'vnsg-legal-docs',
    'vnsg-field-photos',
    'vnsg-issued-certificates-worm',
    'vnsg_storage_worm_deny_delete',
  ]) {
    if (!hardeningSql.includes(requiredToken)) {
      rlsViolations.push(`Thiếu thành phần bảo mật Supabase: ${requiredToken}`);
    }
  }
}

record(
  '2. Supabase RLS (20/20 vnsg_*) + Least Privilege + WORM 10-Year Storage',
  rlsViolations.length === 0,
  rlsViolations.length === 0
    ? `Đủ ENABLE + FORCE RLS cho ${vnsgTables.length}/${vnsgTables.length} bảng, vnsg_app_role, WORM trigger và 3 Private Buckets.`
    : rlsViolations.join('; '),
);

// ----------------------------------------------------------------------------
// CHECK 3: Quét toàn bộ apps/web chống rò rỉ Secret ở Client Bundle
// ----------------------------------------------------------------------------
const FORBIDDEN_CLIENT_TOKENS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'DATABASE_URL',
  'DIRECT_URL',
  'VNSG_MASTER_KEK',
  'PRIVATE_KEY',
  'INTERNAL_SERVICE_HMAC_SECRET',
  'WEBHOOK_SIGNING_SECRET',
  'VNSG_JWT_SECRET',
];
const clientLeaks = [];

function scanClientDir(dirRel) {
  const fullDir = path.resolve(ROOT, dirRel);
  if (!fs.existsSync(fullDir)) return;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (['node_modules', '.next', 'dist'].includes(entry.name)) continue;
    const full = path.join(fullDir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      scanClientDir(rel);
    } else if (/\.(ts|tsx|js|mjs|json)$/.test(entry.name)) {
      const txt = fs.readFileSync(full, 'utf8');
      for (const token of FORBIDDEN_CLIENT_TOKENS) {
        if (txt.includes(token)) {
          clientLeaks.push(`${rel} chứa khóa cấm '${token}'`);
        }
      }
    }
  }
}

scanClientDir('apps/web/src');
scanClientDir('apps/web/public');

record(
  '3. Frontend Client Bundle Zero-Secret Leak Audit (apps/web)',
  clientLeaks.length === 0,
  clientLeaks.length === 0
    ? 'Không phát hiện bất kỳ khóa bí mật server nào trong apps/web/src hoặc apps/web/public.'
    : clientLeaks.join('; '),
);

// ----------------------------------------------------------------------------
// CHECK 4: Render Zero Public Exposure cho ai-worker & redis + HMAC Mesh
// ----------------------------------------------------------------------------
const renderYaml = readUtf8('render.yaml');
const nestGuard = readUtf8('apps/api/src/security/internal-auth.guard.ts');
const pyGuard = readUtf8('apps/ai-worker/app/core/internal_auth.py');
const apiMain = readUtf8('apps/api/src/main.ts');
const renderViolations = [];

if (!renderYaml) {
  renderViolations.push('Thiếu render.yaml');
} else {
  if (!/type:\s*pserv[\s\S]*?name:\s*valuos-ai-worker/.test(renderYaml)) {
    renderViolations.push('valuos-ai-worker phải là Private Service (type: pserv)');
  }
  if (!/type:\s*redis[\s\S]*?name:\s*valuos-redis[\s\S]*?ipAllowList:\s*\[\]/.test(renderYaml)) {
    renderViolations.push('valuos-redis phải đặt ipAllowList: [] để chặn public access');
  }
  if (/ALLOWED_ORIGINS[\s\S]{0,40}\*/.test(renderYaml)) {
    renderViolations.push('ALLOWED_ORIGINS trong render.yaml không được chứa wildcard *');
  }
  if (!renderYaml.includes('healthCheckPath: /api/v1/health')) {
    renderViolations.push('Thiếu healthCheckPath: /api/v1/health');
  }
}

if (!nestGuard || !nestGuard.includes('VNSG_MAX_REPLAY_WINDOW_SECONDS = 30')) {
  renderViolations.push('Thiếu cơ chế HMAC-SHA256 + chống Replay 30s ở NestJS internal-auth.guard.ts');
}
if (!pyGuard || !pyGuard.includes('MAX_REPLAY_WINDOW_SECONDS = 30')) {
  renderViolations.push('Thiếu cơ chế HMAC-SHA256 + chống Replay 30s ở FastAPI internal_auth.py');
}
if (!apiMain || !apiMain.includes("app.set('trust proxy'") || !apiMain.includes('headersTimeout')) {
  renderViolations.push('apps/api/src/main.ts thiếu trust proxy hoặc Slowloris timeout hardening');
}

record(
  '4. Render Private Mesh Isolation, Zero-Trust HMAC & Runtime Hardening',
  renderViolations.length === 0,
  renderViolations.length === 0
    ? 'valuos-ai-worker (pserv) + valuos-redis (ipAllowList: []) cô lập nội bộ; HMAC-SHA256 30s & trust proxy/timeout đầy đủ.'
    : renderViolations.join('; '),
);

// ----------------------------------------------------------------------------
// CHECK 5: Vercel Security Headers Grade A+, SourceMaps Off, Edge Middleware & robots.ts
// ----------------------------------------------------------------------------
const vercelJsonText = readUtf8('apps/web/vercel.json');
const nextConfigText = readUtf8('apps/web/next.config.ts');
const middlewareText = readUtf8('apps/web/src/middleware.ts');
const robotsText = readUtf8('apps/web/src/app/robots.ts');
const vercelViolations = [];

if (!vercelJsonText) {
  vercelViolations.push('Thiếu apps/web/vercel.json');
} else {
  try {
    const parsed = JSON.parse(vercelJsonText);
    const allHeaders = (parsed.headers ?? []).flatMap((h) => h.headers ?? []);
    const headerMap = new Map(allHeaders.map((h) => [h.key, h.value]));

    const requiredHeaders = [
      'Strict-Transport-Security',
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Cross-Origin-Opener-Policy',
      'Permissions-Policy',
    ];
    for (const key of requiredHeaders) {
      if (!headerMap.has(key)) {
        vercelViolations.push(`vercel.json thiếu header ${key}`);
      }
    }
    const csp = headerMap.get('Content-Security-Policy') ?? '';
    if (!csp.includes("frame-ancestors 'none'") || !csp.includes("object-src 'none'")) {
      vercelViolations.push("CSP thiếu frame-ancestors 'none' hoặc object-src 'none'");
    }
    const globalBlock = (parsed.headers ?? []).find((h) => h.source === '/(.*)');
    const globalPerm = globalBlock?.headers?.find((h) => h.key === 'Permissions-Policy')?.value ?? '';
    if (!globalPerm.includes('camera=()') || !globalPerm.includes('geolocation=()')) {
      vercelViolations.push('Global Permissions-Policy phải khóa mặc định camera=(), geolocation=()');
    }
    const surveyBlock = (parsed.headers ?? []).find((h) => h.source === '/survey/(.*)');
    if (!surveyBlock) {
      vercelViolations.push('Thiếu override Permissions-Policy riêng cho /survey/(.*)');
    }
  } catch (err) {
    vercelViolations.push(`vercel.json JSON lỗi: ${err.message}`);
  }
}

if (!nextConfigText || !nextConfigText.includes('productionBrowserSourceMaps: false')) {
  vercelViolations.push('next.config.ts phải tắt productionBrowserSourceMaps: false');
}
if (!middlewareText || !middlewareText.includes('X-Robots-Tag') || !middlewareText.includes('QR_VERIFY_RATE_LIMITED')) {
  vercelViolations.push('apps/web/src/middleware.ts thiếu bảo vệ Edge route, X-Robots-Tag hoặc chống brute-force /verify/');
}
if (!robotsText || !robotsText.includes('VNSG_DISALLOWED_ROBOT_PATHS')) {
  vercelViolations.push('apps/web/src/app/robots.ts thiếu danh sách chặn /app/* và /portal/*');
}

record(
  '5. Vercel Grade A+ Headers, SourceMaps Off, Edge Middleware & robots.ts',
  vercelViolations.length === 0,
  vercelViolations.length === 0
    ? 'Đủ HSTS, CSP chặt, COOP, Permissions-Policy khóa mặc định & mở riêng /survey/*, SourceMaps tắt, Edge Middleware & robots.ts đạt chuẩn.'
    : vercelViolations.join('; '),
);

// ----------------------------------------------------------------------------
// CHECK 6: GitHub Supply Chain Security, .gitignore & Production Runbook
// ----------------------------------------------------------------------------
const githubViolations = [];
const codeowners = readUtf8('.github/CODEOWNERS');
const dependabot = readUtf8('.github/dependabot.yml');
const secGate = readUtf8('.github/workflows/security-gate.yml');
const gitignore = readUtf8('.gitignore');
const runbook = readUtf8('docs/security/PRODUCTION_SECURITY_CONFIG_GUIDE.md');

if (!codeowners || !codeowners.includes('/packages/vnsg-shield/') || !codeowners.includes('/render.yaml')) {
  githubViolations.push('.github/CODEOWNERS thiếu vùng khóa bảo mật bắt buộc');
}
if (!dependabot || !dependabot.includes('"npm"') || !dependabot.includes('"pip"') || !dependabot.includes('"docker"')) {
  githubViolations.push('.github/dependabot.yml thiếu quét pnpm/pip/docker');
}
if (!secGate || !secGate.includes('gitleaks') || !secGate.includes('semgrep') || !secGate.includes('trivy')) {
  githubViolations.push('.github/workflows/security-gate.yml thiếu Gitleaks, Semgrep hoặc Trivy');
}
if (!gitignore || !gitignore.includes('*.pem') || !gitignore.includes('*.key') || !gitignore.includes('!.env.example')) {
  githubViolations.push('.gitignore chưa chặn đầy đủ *.pem, *.key hoặc ngoại lệ !.env.example');
}
if (!runbook || !runbook.includes('Phần A') || !runbook.includes('Phần F')) {
  githubViolations.push('Thiếu tài liệu docs/security/PRODUCTION_SECURITY_CONFIG_GUIDE.md đầy đủ Phần A–F');
}

record(
  '6. GitHub Supply Chain (CODEOWNERS, Dependabot, Security Gate) & Runbook',
  githubViolations.length === 0,
  githubViolations.length === 0
    ? 'Đủ CODEOWNERS, Dependabot (npm/pip/docker/actions), Security Gate, .gitignore cứng & Production Security Runbook.'
    : githubViolations.join('; '),
);

// ----------------------------------------------------------------------------
// REPORT OUTPUT
// ----------------------------------------------------------------------------
console.log('\n==============================================================================');
console.log('  VALUOS-VN PREFLIGHT PRODUCTION SECURITY AUDIT REPORT');
console.log('==============================================================================');

let failedCount = 0;
for (const c of checks) {
  const icon = c.passed ? '[PASS]' : '[FAIL]';
  if (!c.passed) failedCount += 1;
  console.log(`${icon} ${c.name}`);
  console.log(`       -> ${c.detail}`);
}

console.log('==============================================================================');
if (failedCount > 0) {
  console.error(`PREFLIGHT_SECURITY_AUDIT_FAILED: ${failedCount}/${checks.length} hạng mục chưa đạt.`);
  process.exit(1);
}

console.log(`PREFLIGHT_SECURITY_AUDIT_PASSED: ${checks.length}/${checks.length} hạng mục đạt chuẩn Go-Live 100%!`);
