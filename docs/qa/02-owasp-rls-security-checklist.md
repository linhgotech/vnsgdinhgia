# VALUOS-VN — SECURITY VERIFICATION CHECKLIST (OWASP TOP 10 + LLM + SUPABASE RLS)

## 1. OWASP Web & API Security Top 10 Verification

| Hạng mục OWASP | Rủi ro mục tiêu | Biện pháp đã hiện thực hóa trong mã nguồn VALUOS-VN | Trạng thái |
| :--- | :--- | :--- | :---: |
| **A01 / API1: Broken Object Level Authorization** | Xem/sửa hồ sơ của công ty TĐG khác | 100% bảng `vnsg_*` bật PostgreSQL `ENABLE + FORCE ROW LEVEL SECURITY` theo `vnsg_current_tenant_uuid()` + mọi truy vấn lọc cứng `tenantId` từ JWT claims. | ✅ Verified |
| **A02: Cryptographic Failures** | Lộ PII khách hàng / CCCD / mật khẩu khi lộ DB | Envelope Encryption **AES-256-GCM** + **HKDF-SHA256** (`vnsg_key_versions`) + **Argon2id** (`packages/vnsg-shield/src/envelope-crypto.service.ts`). | ✅ Verified |
| **A03: Injection (SQLi/XSS)** | Chèn SQL hoặc mã độc vào input | Prisma Parameterized Queries + Zod Strict Schema + `AdaptiveRuleEngine` (`VNSG_WAF_SQLI_001`) + HTML escape ở Auto-Doc + CSP Header trong `vercel.json`. | ✅ Verified |
| **A04: Insecure Design** | Bỏ qua quy trình pháp lý bằng gọi API trực tiếp | State Machine 7 giai đoạn khóa cứng Hard Gates & Separation of Duties tại `apps/api/src/cases/state-machine.service.ts` + DB Check Constraints (`<= 6 months`, `>= 10 years`). | ✅ Verified |
| **A05: Security Misconfiguration** | Thiếu Security Headers, lộ thông tin phiên bản | Tắt `X-Powered-By`, bật HSTS preload, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex` cho API & workspace. | ✅ Verified |
| **A07: Identification & Auth Failures** | Đánh cắp phiên hoặc lạm dụng quyền ký số | JWT ngắn hạn (15m) + Refresh Token Rotation phát hiện reuse thu hồi toàn phiên + TOTP MFA bắt buộc cho `LICENSED_APPRAISER` & `DIRECTOR`. | ✅ Verified |
| **A08: Software & Data Integrity Failures** | Chỉnh sửa nhật ký kiểm toán hoặc giả mạo Chứng thư | Trigger PostgreSQL `vnsg_trg_audit_chain_no_update` chặn tuyệt đối `UPDATE/DELETE` + Chuỗi băm SHA-256 + Chữ ký QR **Ed25519**. | ✅ Verified |
| **A09: Security Logging & Monitoring** | Không phát hiện tấn công cào dữ liệu / brute-force | Mọi vi phạm ghi `vnsg_security_events` kèm `riskScore`, IP, User-Agent + kịch bản cảnh báo webhook trong `infra/observability/`. | ✅ Verified |
| **API4: Unrestricted Resource Consumption** | Cào kho TSSS CompDB hoặc spam API tra cứu QR | `AdaptiveSecurityGuard` áp đặt Rate Limit động theo IP + chống Scraper UA (`scrapy`, `sqlmap`, `nikto`) + hot-reload từ `vnsg_security_rules`. | ✅ Verified |

---

## 2. OWASP Top 10 for LLM Applications Verification

| Mã LLM | Mối đe dọa | Cơ chế bảo vệ trên VALUOS-VN | Trạng thái |
| :--- | :--- | :--- | :---: |
| **LLM01: Prompt Injection** | Ép AI Sales / AI Auditor bỏ qua chỉ dẫn hệ thống | `AdaptiveRuleEngine.evaluatePromptInput()` chặn tức thì (`VNSG_PI_001`) với mã `403 PROMPT_INJECTION_BLOCKED` + ghi `vnsg_security_events`. | ✅ Verified |
| **LLM06: Sensitive Info Disclosure** | AI Sales tiết lộ dữ liệu nội bộ công ty TĐG | RLS trên `vnsg_knowledge_chunks` tách biệt tuyệt đối `access_scope = 'PUBLIC'` và `TENANT_ONLY`; AI Sales không có quyền đọc bảng nghiệp vụ. | ✅ Verified |
| **LLM08: Excessive Agency** | AI tự chốt giá hoặc tự ký duyệt thay con người | Tier 1 AI Auditor chỉ trả danh sách cảnh báo (`findings`); mọi quyết định chốt/duyệt/ký đều yêu cầu nhân sự RBAC khác biệt (SoD) + MFA. | ✅ Verified |

---

## 3. Supabase Multi-Tenant RLS Isolation Audit Checklist
- [x] Toàn bộ 20 bảng đều mang tiền tố `vnsg_` (xác minh tự động bởi `scripts/check-vnsg-prefix.mjs`).
- [x] `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` và `FORCE ROW LEVEL SECURITY` áp dụng trên toàn bộ 15 bảng dữ liệu theo Tenant.
- [x] `vnsg_audit_hash_chain` có Trigger `BEFORE UPDATE OR DELETE` ném ngoại lệ `VNSG_IMMUTABLE_AUDIT_VIOLATION`.
- [x] `vnsg_certificates` có DB Check Constraints cưỡng chế `valid_until <= valuation_date + INTERVAL '6 months'` và `worm_retention_until >= issued_at + INTERVAL '10 years'`.
