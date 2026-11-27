# VALUOS-VN — PRODUCTION DEPLOYMENT RUNBOOK (5 BƯỚC BẤM DEPLOY)

Hướng dẫn gắn biến môi trường lên **GitHub Secrets ➔ Supabase ➔ Render ➔ Vercel** để đưa VALUOS-VN lên Production Zero-Downtime ngay lập tức.

---

## Bước 1: Khởi tạo Hạ tầng Dữ liệu trên Supabase (`https://supabase.com/`)
1. Tạo dự án PostgreSQL 16 (Region: **Singapore — ap-southeast-1**).
2. Lấy **Connection Pooling URL (`DATABASE_URL`)**, **Direct Connection URL (`DIRECT_URL`)**, `SUPABASE_URL`, và `SUPABASE_SERVICE_ROLE_KEY`.
3. Tạo Bucket lưu trữ riêng tư tên **`vnsg-worm-archive-10y`** và bật chính sách lưu giữ bất biến (Retention/WORM ≥ 10 năm theo TT 30/2024/TT-BTC).
4. Chạy migration Prisma + kịch bản SQL khởi tạo PostGIS, `pgvector`, Trigger bất biến và Multi-tenant RLS:
   ```bash
   pnpm --filter @valuos/api exec prisma db push --schema prisma/schema.prisma
   psql "$DIRECT_URL" -f apps/api/prisma/migrations/0001_vnsg_extensions_rls_triggers.sql
   ```

## Bước 2: Sinh Bộ Khóa Mật mã `VNSG-Shield Core`
Sinh mới hoàn toàn bằng OpenSSL / Node.js (không dùng giá trị mẫu từ `.env.example`):
```bash
# 1. Master KEK 32-byte (64 ký tự Hex) cho AES-256-GCM HKDF
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# 2. JWT & Refresh Secrets (64 ký tự)
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# 3. Cặp khóa Ed25519 ký mã QR Chứng thư
node -e "const c=require('crypto'); const k=c.generateKeyPairSync('ed25519'); console.log(k.privateKey.export({type:'pkcs8',format:'pem'})); console.log(k.publicKey.export({type:'spki',format:'pem'}));"
```

## Bước 3: Triển khai Backend API, AI Worker & Redis trên Render (`https://render.com/`)
1. Kết nối kho GitHub với Render ➔ chọn **New Blueprint Instance** ➔ chọn tệp **`render.yaml`** ở thư mục gốc.
2. Render tự động khởi tạo 3 tài nguyên:
   - `valuos-api` (Web Service, Docker multi-stage, Health Check `/api/v1/health`)
   - `valuos-ai-worker` (Private Service Python 3.12 FastAPI, chỉ mở trong mạng riêng Render)
   - `valuos-redis` (Key Value cho BullMQ & Redis Pub/Sub hot-reload `vnsg_security_rules`)
3. Điền đầy đủ biến vào Environment Group **`valuos-shared-secrets`** trên Render Dashboard và lấy 2 **Deploy Hook URLs**.

## Bước 4: Triển khai Frontend & SEO/QR Portal trên Vercel (`https://vercel.com/`)
1. Import kho GitHub lên Vercel, chọn **Root Directory:** `apps/web` (Vercel tự đọc `apps/web/vercel.json` chứa CSP, HSTS, X-Frame-Options, Permissions-Policy).
2. Khai báo 3 biến môi trường Production trên Vercel:
   - `NEXT_PUBLIC_SITE_URL=https://valuos.vn`
   - `NEXT_PUBLIC_API_URL=https://api.valuos.vn/api/v1`
   - `NEXT_PUBLIC_MAPLIBRE_STYLE_URL=https://demotiles.maplibre.org/style.json`
3. Trỏ tên miền chính `valuos.vn` tới Vercel và `api.valuos.vn` tới Render Web Service `valuos-api`.

## Bước 5: Gắn GitHub Repository Secrets & Kích hoạt CI/CD Tự động
Vào **GitHub Repo ➔ Settings ➔ Secrets and variables ➔ Actions**, thêm:
- `SUPABASE_DATABASE_URL`, `SUPABASE_DIRECT_URL`
- `RENDER_API_DEPLOY_HOOK`, `RENDER_WORKER_DEPLOY_HOOK`
- `VERCEL_TOKEN`
- `VNSG_PROD_API_URL`, `VNSG_SHIELD_SYNC_JWT` (cho workflow đồng bộ luật bảo mật 6 giờ/lần `.github/workflows/vnsg-shield-rule-sync.yml`)

Push lên nhánh `main` ➔ GitHub Actions tự động kiểm định 100% Lint, Typecheck, `vnsg_` Prefix, Zero-Stub, Unit/Security/Pytest, SAST Semgrep, Trivy CVE, Gitleaks và đẩy Zero-Downtime lên Supabase + Render + Vercel.
