# VALUOS-VN — AGILE RELEASE ROADMAP & SPRINT SCHEDULE

**Mô hình triển khai:** 8 Agile Sprints (chu kỳ cố định **2 tuần / Sprint**, tổng 16 tuần).  
**Nguyên tắc:** Loại bỏ hoàn toàn lộ trình phân kỳ 3 giai đoạn cũ; sử dụng chiến lược **Vertical Slicing** trên Monorepo (`Turborepo + pnpm`) để đưa **Production MVP (Release 1.0)** lên hạ tầng thật **Vercel + Render + Supabase** ngay cuối **Sprint 4 (Tuần 8)**.

---

## 1. Lịch trình 8 Agile Sprints chi tiết

| Sprint | Thời gian | Mục tiêu Sprint (Sprint Goal) | Deliverables cụ thể (Definition of Done) | Cột mốc Hạ tầng & Phát hành |
| :--- | :--- | :--- | :--- | :--- |
| **Sprint 1** | Tuần 1–2 | **Nền tảng Monorepo, 20 Bảng `vnsg_*` & `VNSG-Shield Core` v1** | • Khởi tạo Turborepo + pnpm (`apps/web`, `apps/api`, `apps/ai-worker`, `packages/shared-types`, `packages/valuation-rules`, `packages/vnsg-shield`).<br>• Prisma Schema + SQL Migration 20 bảng `vnsg_*`, bật `postgis`, `pgvector`, RLS Multi-tenant & Trigger bất biến `vnsg_audit_hash_chain`.<br>• Auth Argon2id + JWT RS256/EdDSA + Refresh Rotation + TOTP MFA + RBAC/SoD + Envelope Encryption AES-256-GCM.<br>• CI/CD GitHub Actions (Lint, Typecheck, Prisma Validate, Gitleaks, Trivy) deploy Staging. | **Staging Live** (Vercel + Render + Supabase) |
| **Sprint 2** | Tuần 3–4 | **Stage 1–2 Engine, Dynamic Checklist 5 Nhóm TS & Vision OCR** | • Conflict-of-Interest Gate (`vnsg_conflict_entities`), sinh `Case_ID`, Hợp đồng & khóa `valuation_date`.<br>• Dynamic Checklist Engine cho 5 nhóm tài sản (`REAL_ESTATE`, `MACHINERY`, `VEHICLE`, `ENTERPRISE`, `INTANGIBLE`) + 5 trạng thái + Hard Gate + `WAIVED_BY_DIRECTOR` kèm MFA.<br>• FastAPI OCR Pipeline bóc tách có cấu trúc (Sổ đỏ, Đăng kiểm, ĐKKD, Hóa đơn MMTB, Văn bằng TSVH).<br>• Split-Screen Workspace + Dynamic Watermark Viewer + BullMQ nhắc hạn SLA. | Internal Alpha (End-to-End Stage 1–2) |
| **Sprint 3** | Tuần 5–6 | **Stage 3–4: Mobile PWA Khảo sát Offline & PostGIS CompDB GIS** | • PWA Offline-first (`IndexedDB` queue + Resumable sync + Idempotency-Key).<br>• Camera đóng Watermark GPS + Timestamp lên Canvas + Canvas Signature Pad.<br>• MapLibre GL JS truy vấn PostGIS (`ST_DWithin`) gợi ý TSSS từ `vnsg_comparable_assets`.<br>• Hard Gate TT 31/2024: bắt buộc ≥ 3 TSSS có chứng cứ nguồn tin + thuật toán phát hiện ngoại lai (IQR/Z-score). | Field Beta (Kiểm thử thực địa mất sóng 4G) |
| **Sprint 4** | Tuần 7–8 | **Stage 5–6–7 MVP (BĐS & PTVT): Calc Engine, 3-Tier QA, Ký số & QR** | • Calculation Engine chuẩn `Decimal` cho BĐS (So sánh, Chi phí — TT 42) & PTVT (TT 32) + cảnh báo ngưỡng điều chỉnh.<br>• Auto-Doc `docxtpl` + WeasyPrint xuất Báo cáo & Chứng thư TT 30/2024.<br>• 3-Tier QA: Tier 1 AI Compliance Auditor, Tier 2 QC Diff/Return Loop, Tier 3 Kiểm tra Thẻ TĐV (`vnsg_appraiser_licenses`) + Ký số + QR Ed25519 Verify công khai.<br>• Đóng gói WORM 10 năm + neo SHA-256 vào `vnsg_audit_hash_chain`. | 🚀 **RELEASE 1.0: PRODUCTION MVP LIVE** (Pilot 3–5 Công ty TĐG) |
| **Sprint 5** | Tuần 9–10 | **Growth Engine: Public SEO Portal, AI Sales RAG & 10-Credit Trial** | • Public SSR/ISR SEO Hub (5 Silo, JSON-LD, Dynamic `sitemap.xml`, `robots.txt` khóa `/app/*`).<br>• Hybrid RAG trên `vnsg_knowledge_chunks` (`pgvector` HNSW + FTS) + Prompt Injection Firewall.<br>• AI Business Chat Widget 24/7 + Lead Scoring (`vnsg_leads`) + Webhook Smart Handover + Self-serve 10-Credit Trial. | **Release 1.1: SEO & Growth Live** |
| **Sprint 6** | Tuần 11–12 | **Full 5-Asset Calculation Engines & Bank Open API** | • Hoàn thiện Calculation Engine `Decimal`: BĐS Thu nhập/Thặng dư (TT 42), MMTB Chi phí tái tạo/thay thế (TT 32), Doanh nghiệp NAV/FCFF/FCFE/Multiples (TT 36), TSVH Relief from Royalty/MEEM (TT 37).<br>• Bank Open API & Webhook HMAC-SHA256 hai chiều.<br>• Connector xuất Hóa đơn điện tử (MISA/VNPT). | **Release 1.2: Full 5-Asset & Bank API** |
| **Sprint 7** | Tuần 13–14 | **Báo cáo TT 38/2024 BTC, Data Flywheel & Adaptive Shield v2** | • Tổng hợp tự động sổ theo dõi HĐ, doanh thu, Chứng thư xuất biểu mẫu Cục Quản lý giá (TT 38/2024).<br>• CompDB Data Flywheel tự ẩn danh PII & nạp ngược TSSS đã ký.<br>• Adaptive Security Rule Engine hot-reload qua Redis Pub/Sub + Automated Legal Content Sync Pipeline. | **Release 1.3: Regulatory & Adaptive Shield** |
| **Sprint 8** | Tuần 15–16 | **Hardening, k6 Load Test, Security Audit & Full Production GA** | • k6 Stress Test (500 concurrent VUs, xác minh p95 < 500ms, error rate < 1%).<br>• OWASP Web/API/LLM Top 10 Audit + Cross-tenant RLS Fuzzing + Tamper Drill `vnsg_audit_hash_chain`.<br>• DR Backup/Restore Drill cho WORM 10 năm + Sentry/Prometheus/Telegram Alerting. | 🏆 **RELEASE 2.0: FULL PRODUCTION GA** |

---

## 2. Phân bổ Tải & Ma trận Bàn giao giữa 10 Agent Chuyên gia

| Agent | Trách nhiệm chính | Tệp Đầu ra Khóa cứng (SSOT) | Cổng Kiểm định (Gate) |
| :--- | :--- | :--- | :--- |
| **Agent 1 (PM)** | Charter, Sprint Plan, Risk Register, TCO | `docs/pm/*` | Gate 1: Đủ 4 tệp, không placeholder |
| **Agent 2 (BA)** | Personas RBAC/SoD, Epics, Gherkin, Legal JSON | `docs/ba/*`, `packages/valuation-rules/src/{checklists,legal-thresholds}.json` | Gate 2: JSON hợp lệ, đủ 5 nhóm TS & 5 trạng thái |
| **Agent 3 (Growth)** | Funnel, AI Scripts, Lead Scoring, RAG KB | `docs/growth/*`, `packages/valuation-rules/src/lead-scoring.ts` | Gate 3: JSON & TS chuẩn, scoring 0–100 |
| **Agent 4 (SEO)** | Silo, URL/Sitemap, JSON-LD, E-E-A-T | `docs/seo/*`, `packages/valuation-rules/src/seo-schemas.ts` | Gate 4: Validate JSON-LD, không xung đột route |
| **Agent 5 (UI/UX)** | IA 3 bề mặt, Flows, 4 Wireframes, Tokens | `docs/design/*`, `apps/web/src/styles/tokens.css` | Gate 5: Tokens JSON/CSS khớp 100% |
| **Agent 6 (Architect)** | Monorepo, Mermaid, OpenAPI, Shared Types, Prisma `vnsg_*` + RLS | `packages/shared-types/*`, `apps/api/prisma/*`, `docs/architecture/*` | Gate 6: 100% `vnsg_`, `prisma validate` PASS, TS compile PASS |
| **Agent 8 (Back-End)** | `packages/vnsg-shield`, NestJS API, FastAPI Calc/OCR/AutoDoc | `packages/vnsg-shield/*`, `apps/api/src/*`, `apps/ai-worker/*` | Gate 8: `api build` PASS, `pytest` PASS, 0 stub |
| **Agent 7 (Front-End)** | Next.js 15 Workspace, Kanban, GIS Map, Offline PWA, SEO & QR UI | `apps/web/src/*`, `apps/web/vercel.json` | Gate 7: `web typecheck`, `lint`, `build` PASS |
| **Agent 9 (QA/SecOps)** | Test Matrix, OWASP/RLS Checklist, E2E/Shield/SEO Specs, k6 Stress | `docs/qa/*`, `apps/api/test/*`, `tests/seo/*`, `tests/load/*` | Gate 9: Toàn bộ Test Suite `pnpm test` PASS |
| **Agent 10 (DevOps)** | Dockerfiles, `render.yaml`, Compose, CI/CD, Shield Sync, Observability | `Dockerfile`, `render.yaml`, `docker-compose.yml`, `.github/workflows/*`, `infra/*`, `DEPLOYMENT_RUNBOOK.md` | Gate 10: YAML/Docker valid, Full Monorepo Lint/Typecheck/Test PASS |
