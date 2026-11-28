# HƯỚNG DẪN CẤU HÌNH BẢO MẬT PRODUCTION CHI TIẾT — VALUOS-VN
*(Runbook Go-Live Thực chiến trên 4 Nền tảng: GitHub · Supabase · Render · Vercel + Tên miền `.vn`)*

**Phạm vi tuân thủ:** Luật Giá 16/2023/QH15 · Nghị định 78/2024/NĐ-CP · Thông tư 30, 31, 32, 36, 37, 38, 42/2024/TT-BTC · Kiến trúc `VNSG-Shield Core` · Quy ước 100% tiền tố `vnsg_`.

> **Cảnh báo An toàn Tuyệt đối (Zero Secret Commit):** Mở song song 4 trình duyệt (GitHub, Supabase, Render, Vercel) và chỉ dán khóa bí mật trực tiếp vào Secret Vault của từng nền tảng. Chạy lệnh sinh khóa cục bộ tại máy bảo mật của bạn:
> ```bash
> node scripts/security/generate-prod-keys.mjs
> ```
> Sau khi dán xong vào Secret Vault, chạy `Clear-Host` (PowerShell) hoặc `clear` (macOS/Linux) để xóa lịch sử màn hình.

---

## Phần A — Ma trận Phân bổ Biến môi trường & Khóa bí mật (Secrets Matrix)

| Tên Biến môi trường | Cách sinh / Nguồn lấy | GitHub Actions | Supabase | Render API (`valuos-api`) | Render AI Worker (`valuos-ai-worker`) | Vercel (`apps/web`) | Chu kỳ Xoay vòng |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `DATABASE_URL` | Supabase Pooler **Port 6543** (`vnsg_app_role` + `?pgbouncer=true&sslmode=require`) | ❌ | Nguồn | ✅ (`valuos-api-secrets`) | ❌ | ❌ | 90 ngày |
| `DIRECT_URL` | Supabase Direct **Port 5432** (`postgres` admin + `?sslmode=verify-full`) | ✅ (Env `production`) | Nguồn | ✅ (chỉ migration) | ❌ | ❌ | 90 ngày |
| `SUPABASE_URL` | Supabase Project Settings ➔ API | ❌ | Nguồn | ✅ (`valuos-shared-secrets`) | ✅ (`valuos-shared-secrets`) | ❌ | Cố định theo Project |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Project Settings ➔ API (`service_role` secret) | ❌ | Nguồn | ✅ (`valuos-shared-secrets`) | ✅ (`valuos-shared-secrets`) | ❌ **CẤM** | 90 ngày / Khi nghi rò rỉ |
| `VNSG_MASTER_KEK_V1` | `generate-prod-keys.mjs` (256-bit Hex — 64 ký tự) | ❌ | Ghi digest vào `vnsg_key_versions` | ✅ (`valuos-api-secrets`) | ❌ | ❌ **CẤM** | 180 ngày (Zero-Downtime V1➔V2) |
| `VNSG_ACTIVE_KEY_VERSION` | Số nguyên phiên bản khóa đang hoạt động (`1`, `2`...) | ❌ | Khớp `vnsg_key_versions` | ✅ (`1`) | ❌ | ❌ | Khi xoay vòng KEK |
| `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` | `generate-prod-keys.mjs` (Cặp khóa Ed25519 PEM) | ❌ | ❌ | ✅ (`valuos-api-secrets`) | ❌ | ❌ **CẤM** | 90 ngày |
| `VNSG_JWT_SECRET` & `VNSG_JWT_REFRESH_SECRET` | `generate-prod-keys.mjs` (48-byte base64url) | ❌ | ❌ | ✅ (`valuos-api-secrets`) | ❌ | ❌ **CẤM** | 90 ngày |
| `QR_SIGNING_PRIVATE_KEY` / `QR_SIGNING_PUBLIC_KEY` | `generate-prod-keys.mjs` (Ed25519 chống giả Chứng thư) | ❌ | ❌ | ✅ (`valuos-api-secrets`) | ❌ | ❌ **CẤM** | 365 ngày (lưu khóa cũ xác minh chứng thư cũ) |
| `INTERNAL_SERVICE_HMAC_SECRET` | `generate-prod-keys.mjs` (256-bit Hex — ký HMAC 30s) | ❌ | ❌ | ✅ (`valuos-shared-secrets`) | ✅ (`valuos-shared-secrets`) | ❌ **CẤM** | 90 ngày |
| `WEBHOOK_SIGNING_SECRET` | `generate-prod-keys.mjs` (256-bit Hex — ký Webhook Ngân hàng/CRM) | ❌ | ❌ | ✅ (`valuos-api-secrets`) | ❌ | ❌ **CẤM** | 90 ngày |
| `ALLOWED_ORIGINS` | Danh sách Origin thật cách nhau dấu phẩy (cấm `*`) | ❌ | ❌ | ✅ (`https://valuos.vn,https://www.valuos.vn`) | ❌ | ❌ | Khi đổi tên miền |
| `LLM_API_KEY` | Google AI Studio / OpenAI Production Key (bật giới hạn chi tiêu) | ❌ | ❌ | ❌ | ✅ (`valuos-worker-secrets`) | ❌ **CẤM** | 90 ngày |
| `SENTRY_DSN` & `ALERT_WEBHOOK_URL` | Sentry Project + Telegram/Slack Webhook | ❌ | ❌ | ✅ (`valuos-shared-secrets`) | ✅ (`valuos-shared-secrets`) | ❌ | Khi đổi kênh trực |
| `NEXT_PUBLIC_SITE_URL` | `https://valuos.vn` | ❌ | ❌ | ✅ | ❌ | ✅ | Cố định |
| `NEXT_PUBLIC_API_URL` | `https://api.valuos.vn/api/v1` | ❌ | ❌ | ❌ | ❌ | ✅ | Cố định |
| `NEXT_PUBLIC_MAPLIBRE_STYLE_URL` | URL bản đồ vector style hợp lệ | ❌ | ❌ | ❌ | ❌ | ✅ | Cố định |
| `RENDER_API_DEPLOY_HOOK` / `RENDER_WORKER_DEPLOY_HOOK` | Render Service Settings ➔ Deploy Hook | ✅ (Env `production`) | ❌ | Nguồn | Nguồn | ❌ | 180 ngày |
| `VERCEL_TOKEN` | Vercel Account Settings ➔ Tokens (Scope: chỉ project VALUOS-VN) | ✅ (Env `production`) | ❌ | ❌ | ❌ | Nguồn | 90 ngày |

---

## Phần B — Hướng dẫn Click-by-Click trên GitHub (`https://github.com/`)

1. **Cập nhật GitHub Handles trong `.github/CODEOWNERS`:**
   - Mở tệp `.github/CODEOWNERS`, thay `@valuos-secops-lead`, `@valuos-chief-architect`, `@valuos-dba-lead`, `@valuos-devops-lead` bằng tài khoản/nhóm thật của tổ chức.
2. **Thiết lập Repository Rulesets bảo vệ nhánh `main`:**
   - Vào **Settings ➔ Rules ➔ Rulesets ➔ New branch ruleset**.
   - Đặt tên `vnsg-main-protection`, Enforcement status: **Active**, Target branches: **Default branch (`main`)**.
   - Bật bắt buộc các quy tắc:
     - ☑ **Restrict deletions** & ☑ **Block force pushes**.
     - ☑ **Require a pull request before merging** (Required approvals: `1`, bật ☑ **Require review from Code Owners** và ☑ **Dismiss stale pull request approvals**).
     - ☑ **Require status checks to pass** ➔ chọn bắt buộc toàn bộ 4 job của `.github/workflows/security-gate.yml` (`1. Gitleaks Full History Secret Scan`, `2. VNSG Prefix, RLS, Zero-Client-Secret & Hardening Gate`, `3. SAST OWASP Top 10 (Semgrep + CodeQL)`, `4. Trivy CVE Scan`) và job test của `ci-cd-vnsg.yml`.
3. **Bật Code Security, Secret Scanning & Dependabot:**
   - Vào **Settings ➔ Code security and analysis**.
   - Bật **Dependabot alerts**, **Dependabot security updates**, **Secret scanning** và đặc biệt bật **Push protection** (chặn ngay từ lệnh `git push` nếu lập trình viên lỡ dính khóa bí mật).
4. **Tạo GitHub Environment `production` có duyệt tay trước khi chạy Migration:**
   - Vào **Settings ➔ Environments ➔ New environment ➔ đặt tên `production`**.
   - Bật ☑ **Required reviewers** ➔ thêm Giám đốc kỹ thuật / SecOps Lead (đảm bảo không có migration tự động chạy lên Supabase Production khi chưa có xác nhận).
   - Tại **Deployment branches and tags** ➔ chọn **Selected branches** ➔ chỉ cho phép `main`.
5. **Nạp GitHub Actions Secrets (trong Environment `production`):**
   - Nạp: `SUPABASE_DATABASE_URL`, `SUPABASE_DIRECT_URL`, `RENDER_API_DEPLOY_HOOK`, `RENDER_WORKER_DEPLOY_HOOK`, `VERCEL_TOKEN`, `VNSG_PROD_API_URL`, `VNSG_SHIELD_SYNC_JWT`.

---

## Phần C — Hướng dẫn Click-by-Click trên Supabase (`https://supabase.com/`)

1. **Khởi tạo Dự án & Bật SSL Enforcement:**
   - Tạo Project chọn Region **Singapore (`ap-southeast-1`)**, mật khẩu Postgres tối thiểu 24 ký tự ngẫu nhiên.
   - Vào **Project Settings ➔ Database ➔ SSL Configuration** ➔ bật **Enforce SSL on incoming connections** (từ chối mọi kết nối không mã hóa TLS).
   - Bật **Network Restrictions** (nếu dùng gói Pro/Team trở lên): chỉ whitelist dải Outbound IP tĩnh của Render Singapore và IP văn phòng quản trị.
2. **Khởi tạo 20 bảng `vnsg_*` & Chạy Script Hardening theo đúng thứ tự 2 bước:**
   - **Bước 2.1 — Tạo đủ 20 bảng `vnsg_*`, PostGIS/pgvector & Seed Rules (chọn 1 trong 2 cách):**
     - *Cách 1 (Khuyên dùng — 100% trên trình duyệt, không lỗi IPv6):* Mở **Supabase Dashboard ➔ SQL Editor ➔ New Query**, dán toàn bộ nội dung tệp **`infra/supabase/00_create_vnsg_schema.sql`** và nhấn **Run** (an toàn chạy lại nhiều lần — idempotent).
     - *Cách 2 (Qua CLI cục bộ / CI):* Dùng chuỗi kết nối **Session Pooler (IPv4, port 5432)** rồi chạy:
       ```bash
       pnpm --filter @valuos/api exec prisma db push --schema prisma/schema.prisma
       ```
   - **Bước 2.2 — Khóa bảo mật Production (RLS 20/20 bảng + Role tối thiểu + WORM 10 năm + 3 Private Buckets):**
     - Mở **Supabase Dashboard ➔ SQL Editor ➔ New Query**, dán toàn bộ nội dung tệp **`infra/supabase/security-hardening.sql`** và nhấn **Run** (chỉ chạy SAU khi Bước 2.1 đã hoàn tất).
   - **Bước 2.3 — Cấp mật khẩu đăng nhập riêng cho tài khoản ứng dụng `vnsg_app_role`** (chỉ có quyền tối thiểu, không thể `DROP`/`TRUNCATE`/`DELETE` Audit Chain):
     ```sql
     ALTER ROLE vnsg_app_role WITH LOGIN PASSWORD '<MAT_KHAU_MANH_32_KY_TU>';
     ```
3. **Kiểm tra Xác minh RLS 20/20 bảng `vnsg_*`:**
   - Vào **Table Editor** ➔ kiểm tra 20/20 bảng từ `vnsg_tenants` đến `vnsg_seo_pages` đều hiện huy hiệu xanh **RLS enabled**.
   - Chạy nhanh câu lệnh xác minh trong SQL Editor:
     ```sql
     SELECT relname, relrowsecurity, relforcerowsecurity
     FROM pg_class
     WHERE relname LIKE 'vnsg_%' AND relkind = 'r'
     ORDER BY relname;
     ```
     *(Mọi dòng bắt buộc phải trả về `relrowsecurity = true` và `relforcerowsecurity = true`.)*
4. **Kiểm tra 3 Private Storage Buckets & Khóa WORM 10 năm:**
   - Vào **Storage ➔ Buckets** ➔ xác nhận đủ 3 bucket sau đều ở trạng thái **Private (Public = OFF)**:
     1. `vnsg-legal-docs` (Hồ sơ pháp lý, Sổ đỏ, BCTC — giới hạn 25 MB, chỉ PDF/Ảnh)
     2. `vnsg-field-photos` (Ảnh khảo sát Watermark GPS — giới hạn 15 MB)
     3. `vnsg-issued-certificates-worm` (Chứng thư & Gói WORM 10 năm — đã gắn Restrictive Policy chặn `UPDATE`/`DELETE`)
   - Mọi bản xem tài liệu trên trình duyệt chỉ cấp **Signed URL thời hạn ngắn 60–300 giây** từ `apps/api`.
5. **Cấu hình Authentication & MFA Bắt buộc:**
   - Vào **Authentication ➔ Providers ➔ Email**: tắt **Allow new users to sign up** nếu chỉ cấp tài khoản theo doanh nghiệp Tenant (hoặc bắt buộc **Confirm email** + chống spam).
   - Vào **Authentication ➔ Multi-Factor**: bật **TOTP (App Authenticator)**; ứng dụng `apps/api` đã cưỡng chế cứng TOTP 6 số cho `LICENSED_APPRAISER` & `DIRECTOR` ở tầng Auth & Ký Chứng thư.
6. **Bật PITR & Kế hoạch Lưu trữ 10 năm (Thông tư 30/2024/TT-BTC):**
   - Vào **Project Settings ➔ Database ➔ Backups** ➔ kích hoạt **Point-in-Time Recovery (PITR)** (RPO ≤ 15 phút).
   - Kết hợp đồng bộ định kỳ gói ZIP Chứng thư + `vnsg_audit_hash_chain` từ `vnsg-issued-certificates-worm` sang kho sao lưu lạnh có **Object Lock Compliance Mode 3.653 ngày** (10 năm) và chạy kiểm định định kỳ bằng `node infra/observability/verify-worm-backup.mjs`.

---

## Phần D — Hướng dẫn Click-by-Click trên Render (`https://render.com/`)

1. **Triển khai từ Blueprint `render.yaml`:**
   - Vào **Render Dashboard ➔ New + ➔ Blueprint** ➔ chọn kho GitHub VALUOS-VN ➔ nhánh `main`.
   - Render sẽ đọc `render.yaml` và tạo đồng thời 3 tài nguyên tại vùng **Singapore**:
     - `valuos-api` (**Web Service** — chỉ dịch vụ này mở HTTPS công khai)
     - `valuos-ai-worker` (**Private Service** — **không có Public URL**, chỉ nhận kết nối nội bộ từ `valuos-api`)
     - `valuos-redis` (**Key Value** — `ipAllowList: []`, **chỉ truy cập trong Render Private Network**)
2. **Xác minh Cô lập Mạng Nội bộ (Zero Public Exposure):**
   - Mở trang chi tiết `valuos-ai-worker` ➔ xác nhận mục **Internal Address** chỉ dạng `valuos-ai-worker:8000`, tuyệt đối không có địa chỉ `.onrender.com` công khai.
   - Mở trang chi tiết `valuos-redis` ➔ tab **Access Control** ➔ xác nhận danh sách External IP Allowlist rỗng hoàn toàn (`0 external IPs allowed`).
3. **Nạp Khóa bí mật vào 3 Environment Groups:**
   - Vào **Environment Groups** ➔ lần lượt nạp giá trị thật từ Bước `generate-prod-keys.mjs` vào:
     - `valuos-shared-secrets`: `INTERNAL_SERVICE_HMAC_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SENTRY_DSN`, `ALERT_WEBHOOK_URL`
     - `valuos-api-secrets`: `DATABASE_URL` (port 6543, `vnsg_app_role`, `sslmode=require`), `DIRECT_URL` (port 5432, `sslmode=verify-full`), `VNSG_MASTER_KEK_V1`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `VNSG_JWT_SECRET`, `VNSG_JWT_REFRESH_SECRET`, `QR_SIGNING_PRIVATE_KEY`, `QR_SIGNING_PUBLIC_KEY`, `WEBHOOK_SIGNING_SECRET`, `ALLOWED_ORIGINS=https://valuos.vn,https://www.valuos.vn`
     - `valuos-worker-secrets`: `LLM_API_KEY`
4. **Khóa Auto-Deploy theo GitHub Security Gate & Health Check:**
   - Trong `render.yaml` đã đặt `autoDeploy: false` để Render **không bao giờ deploy mã chưa qua Security Gate**.
   - Vào **Settings ➔ Deploy Hook** của `valuos-api` và `valuos-ai-worker` ➔ copy 2 URL dán vào GitHub Secrets (`RENDER_API_DEPLOY_HOOK`, `RENDER_WORKER_DEPLOY_HOOK`). Khi CI Security Gate + Test xanh 100%, GitHub Actions sẽ kích hoạt deploy Zero-Downtime và chờ `/api/v1/health` trả HTTP 200.
5. **Gắn Tên miền API & Cảnh báo Sự cố:**
   - Vào `valuos-api` ➔ **Settings ➔ Custom Domains** ➔ thêm `api.valuos.vn` (SSL tự động qua Let's Encrypt).
   - Bật **Notifications** (Slack/Telegram/Email) cho Deploy Failed, OOM Kill và High CPU/Memory (> 80%).

---

## Phần E — Hướng dẫn Click-by-Click trên Vercel & Tên miền `.vn`

1. **Kết nối Project Frontend (`apps/web`):**
   - Vào **Vercel Dashboard ➔ Add New Project** ➔ chọn repo VALUOS-VN.
   - Đặt **Root Directory:** `apps/web` (Vercel tự đọc `apps/web/vercel.json` chứa đủ HSTS, CSP Grade A+, COOP, Permissions-Policy tách riêng `/survey/*`).
2. **Nạp ĐÚNG 3 biến `NEXT_PUBLIC_*` tối thiểu (Tuyệt đối không nạp khóa server):**
   - `NEXT_PUBLIC_SITE_URL=https://valuos.vn`
   - `NEXT_PUBLIC_API_URL=https://api.valuos.vn/api/v1`
   - `NEXT_PUBLIC_MAPLIBRE_STYLE_URL=https://demotiles.maplibre.org/style.json`
   - Kiểm tra `productionBrowserSourceMaps: false` đã bật trong `apps/web/next.config.ts` để không lộ mã nguồn TypeScript trên trình duyệt.
3. **Cấu hình Vercel Firewall & Rate Limit Rules:**
   - Vào **Project ➔ Firewall ➔ Configure**:
     - Bật **Attack Challenge Mode** khi phát hiện lưu lượng DDoS bất thường.
     - Tạo **Rule 1 (Chống Brute-force tra cứu QR):** Path starts with `/verify/` ➔ Rate Limit **20 requests / 60 seconds / IP** ➔ Action: **Deny (429)** (bảo vệ song song với Edge Middleware `apps/web/src/middleware.ts`).
     - Tạo **Rule 2 (Chống Spam Form Lead & AI Chat):** Path matches `/api/v1/public/*` ➔ Rate Limit **15 requests / 60 seconds / IP** ➔ Action: **Challenge**.
     - Tạo **Rule 3 (Chặn Bot Quét Lỗ hổng):** User-Agent contains `sqlmap`, `nikto`, `scrapy`, `masscan` ➔ Action: **Deny (403)**.
4. **Cấu hình DNS Chuẩn cho Tên miền `.vn` (Mắt Bão / Cloudflare):**
   - **Bản ghi gốc (`valuos.vn`):** `A` ➔ `76.76.21.21` (Vercel) hoặc CNAME Flattening trên Cloudflare (khuyến nghị DNS Only / Full Strict SSL).
   - **Bản ghi `www.valuos.vn`:** `CNAME` ➔ `cname.vercel-dns.com` (Redirect 301 sang `https://valuos.vn`).
   - **Bản ghi `api.valuos.vn`:** `CNAME` ➔ `<valuos-api-slug>.onrender.com`.
   - **Bản ghi CAA (Certificate Authority Authorization — chống cấp chứng chỉ SSL giả):**
     - `valuos.vn` `CAA` `0 issue "letsencrypt.org"`
     - `valuos.vn` `CAA` `0 issue "pki.goog"`
   - **Bật DNSSEC** tại nhà đăng ký tên miền `.vn` (Mắt Bão / VNNIC / Cloudflare) và bật **Force HTTPS Redirect** + **TLS 1.2/1.3 Minimum**.

---

## Phần F — Quy trình Xoay vòng Khóa Zero-Downtime & Ứng phó Sự cố (Incident Response)

### 1. Xoay vòng Khóa `VNSG_MASTER_KEK_V1` ➔ `V2` Không Downtime
1. Chạy `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` cục bộ để sinh `VNSG_MASTER_KEK_V2` và tính `SHA-256 digest`.
2. Thêm bản ghi phiên bản `key_version = 2` (`status = 'ACTIVE'`) vào bảng `vnsg_key_versions` (giữ bản ghi `key_version = 1` ở trạng thái `ROTATING`).
3. Trên Render (`valuos-api-secrets`), **giữ nguyên `VNSG_MASTER_KEK_V1`**, thêm biến `VNSG_MASTER_KEK_V2`, sau đó nâng `VNSG_ACTIVE_KEY_VERSION=2` ➔ Redeploy `valuos-api`. Mọi dữ liệu mới mã hóa bằng `v2`, dữ liệu cũ vẫn giải mã được bằng `v1`.
4. Chạy job nền gọi `EnvelopeCryptoService.rotateFieldEnvelope(ciphertext, tenantId, 2)` để bọc lại DEK các trường PII trong `vnsg_valuation_cases`, `vnsg_conflict_entities`, `vnsg_users`, `vnsg_asset_profiles` từ tiền tố `v1:` sang `v2:`.
5. Khi 100% bản ghi đã ở `v2:`, chuyển `key_version = 1` sang `RETIRED` trong `vnsg_key_versions` và gỡ `VNSG_MASTER_KEK_V1` khỏi Render.

### 2. Đẩy Luật Chặn Khẩn cấp Không Downtime (`vnsg_security_rules` Hot-Reload)
Khi phát hiện mẫu tấn công Prompt Injection, Scraping hoặc IP tấn công mới trên `vnsg_security_events`:
1. Chèn/cập nhật bản ghi vào `vnsg_security_rules` (ví dụ `rule_code = 'VNSG_EMERGENCY_001'`, `action = 'BLOCK'`, `is_enabled = true`).
2. Gọi API quản trị (hoặc kích hoạt tay workflow `.github/workflows/vnsg-shield-rule-sync.yml`):
   ```bash
   curl -X POST https://api.valuos.vn/api/v1/shield/rules/reload \
     -H "Authorization: Bearer <SUPER_ADMIN_OR_DIRECTOR_JWT>"
   ```
3. `VnsgShieldService` phát tín hiệu lên kênh Redis Pub/Sub `vnsg:shield:rules:updated` ➔ toàn bộ các instance `valuos-api` trên Render nạp luật mới vào RAM trong **< 2 giây** mà không khởi động lại dịch vụ.

### 3. Lệnh Kiểm toán Toàn vẹn Chuỗi Băm 10 năm (`vnsg_audit_hash_chain`)
- Kiểm tra tự động hằng đêm (hoặc ngay lập tức khi có nghi ngờ xâm nhập DB):
  1. Xác minh Trigger WORM & RLS còn nguyên vẹn:
     ```bash
     node infra/observability/verify-worm-backup.mjs
     ```
  2. Gọi `AuditHashChainService.verifyChainIntegrity(records)` trên toàn bộ bản ghi `vnsg_audit_hash_chain` theo từng `tenant_id`. Nếu trả về `valid = false` tại `brokenAtSequence`, lập tức cô lập tài khoản nghi vấn, giữ nguyên snapshot PITR Supabase làm chứng cứ pháp lý và kích hoạt quy trình thông báo sự cố.
