# VALUOS-VN — SYSTEM ARCHITECTURE SPECIFICATION

## 1. Luận cứ Kiến trúc trên Hạ tầng Cố định (GitHub + Supabase + Render + Vercel)

| Tầng hệ thống | Công nghệ lựa chọn | Nền tảng triển khai | Luận cứ kỹ thuật & Pháp lý |
| :--- | :--- | :--- | :--- |
| **Frontend & SEO/PWA** | Next.js 15 (App Router), React 19, TypeScript strict, Tailwind CSS, MapLibre GL JS, TanStack Query v5, Zustand | **Vercel** | Edge SSR/ISR đạt LCP < 2.5s cho 5 SEO Silos; On-Demand Revalidation khi VBPL thay đổi; cô lập trình duyệt & Offline-first PWA cho khảo sát hiện trường. |
| **Core Backend API** | NestJS 11, TypeScript strict, Prisma ORM, BullMQ + Redis, Zod, Swagger | **Render (Web Service)** | Clean Architecture rõ rệt cho State Machine 7 giai đoạn & Hard Gates; BullMQ xử lý bất đồng bộ OCR/Auto-Doc/Nhắc SLA không chặn HTTP thread. |
| **AI, OCR & Calc Engine** | Python 3.12, FastAPI, Pydantic v2, `decimal.Decimal`, NumPy/SciPy, `docxtpl`, WeasyPrint | **Render (Private Service)** | Hệ sinh thái tính toán tài chính & khoa học dữ liệu chuẩn xác tuyệt đối bằng `Decimal`; sinh DOCX/PDF TT 30/2024 chất lượng in ấn; chạy trong mạng riêng tư Render. |
| **Data, GIS, Vector & WORM** | PostgreSQL 16 + `PostGIS` + `pgvector` + Row Level Security + WORM Bucket | **Supabase** | Hợp nhất 1 nguồn chân lý (SSOT) cho dữ liệu quan hệ (`vnsg_*`), không gian địa lý TSSS (PostGIS GIST), tìm kiếm vector RAG (`pgvector` HNSW), cô lập Multi-tenant tại tầng DB (RLS) và lưu trữ bất biến 10 năm. |
| **Security Core** | `packages/vnsg-shield` (AES-256-GCM + HKDF, Argon2id, SHA-256 Hash Chain, Ed25519 QR, Adaptive Rules) | Dùng chung qua Monorepo | Thống nhất thuật toán mật mã, kiểm định tính toàn vẹn Audit Chain và hot-reload luật bảo mật qua Redis Pub/Sub < 5 giây. |

---

## 2. Sơ đồ Kiến trúc Hệ thống (System Architecture Diagram)

```mermaid
flowchart TB
    subgraph Clients["Người dùng & Đối tác Bên ngoài"]
        SEOUser["Khách SEO / Tra cứu QR"]
        StaffWeb["Web Workspace (6 Vai trò RBAC)"]
        FieldPWA["Mobile PWA Offline-first (GPS + Camera)"]
        BankLOS["Hệ thống Ngân hàng (Bank Open API / Webhook)"]
    end

    subgraph Edge["Vercel Edge Network (apps/web)"]
        NextSSR["Next.js 15 SSR/ISR (Public SEO + /verify/[code])"]
        NextApp["Next.js Workspace + Split-Screen Watermark + MapLibre"]
        ServiceWorker["PWA Offline IndexedDB Sync Queue"]
    end

    subgraph RenderPrivate["Render Cloud (render.yaml IaC)"]
        API["apps/api (NestJS 11 + VNSG-Shield Core)"]
        Redis["Render Key Value / Redis (BullMQ + Rule Pub/Sub + Rate Limit)"]
        Worker["apps/ai-worker (Python 3.12 FastAPI — Decimal Calc + OCR + Auto-Doc + AI Auditor)"]
    end

    subgraph SupabaseCloud["Supabase Platform (100% vnsg_* Prefix)"]
        PG["PostgreSQL 16 (20 bảng vnsg_* + Multi-tenant RLS + Immutable Triggers)"]
        PostGIS["PostGIS GIST (vnsg_comparable_assets & Field GPS)"]
        PGVector["pgvector HNSW (vnsg_knowledge_chunks Hybrid RAG)"]
        WORM["Supabase Storage (WORM Archive Policy 10 năm)"]
    end

    subgraph External["Hạ tầng Bổ trợ & CI/CD"]
        GitHub["GitHub + Actions (CodeQL, Trivy, Gitleaks, Rule Sync)"]
        HSM["USB Token Bridge / Cloud HSM CA"]
        Alert["Sentry + OpenTelemetry + Telegram/Zalo Alerts"]
    end

    SEOUser --> NextSSR
    StaffWeb --> NextApp
    FieldPWA --> ServiceWorker
    ServiceWorker -->|"Idempotent Sync HTTPS"| API
    NextSSR -->|"Public SEO / Leads / QR Verify"| API
    NextApp -->|"JWT + MFA + CSRF/RBAC"| API
    BankLOS <-->|"HMAC-SHA256 Webhook"| API

    API <--> Redis
    API -->|"Internal Auth + BullMQ"| Worker
    API <--> PG
    API <--> PostGIS
    API <--> PGVector
    API <--> WORM
    Worker <--> WORM
    Worker <--> PGVector

    API <--> HSM
    API --> Alert
    GitHub -->|"Zero-Downtime Deploy"| Edge
    GitHub -->|"Zero-Downtime Deploy"| RenderPrivate
    GitHub -->|"Safe Migrations + Shield Rules"| PG
```

---

## 3. Luồng Cô lập Multi-Tenant & Bảo vệ Dữ liệu
1. Mọi yêu cầu đã xác thực đi qua `VnsgAuthGuard` ➔ giải mã `tenantId`, `userId`, `role` từ JWT.
2. Trước mọi truy vấn Prisma trên dữ liệu tenant, middleware thiết lập phiên giao dịch PostgreSQL:
   `SELECT set_config('app.current_tenant_id', $1, true);`
3. Chính sách **Supabase RLS** (`vnsg_rls_*`) tự động lọc cứng `tenant_id = current_setting('app.current_tenant_id', true)::uuid`, loại bỏ 100% rủi ro rò rỉ dữ liệu chéo ngay cả khi tầng ứng dụng quên mệnh đề `WHERE`.
