# VALUOS-VN — FUNCTIONAL & NON-FUNCTIONAL REQUIREMENTS MATRIX

## 1. Danh mục Yêu cầu Chức năng (Functional Requirements — FR)

| Mã FR | Phân hệ | Đặc tả yêu cầu bắt buộc | Bảng `vnsg_*` & Dịch vụ thực thi |
| :--- | :--- | :--- | :--- |
| **FR-01** | Multi-Tenant & IAM | Cô lập đa doanh nghiệp TĐG; RBAC 6 vai trò + `SUPER_ADMIN`; JWT RS256/EdDSA + Refresh Rotation chống reuse; TOTP MFA bắt buộc cho `LICENSED_APPRAISER` & `DIRECTOR`. | `vnsg_tenants`, `vnsg_users`, `apps/api/src/auth` |
| **FR-02** | Legal Guardrails | Chặn Conflict-of-Interest (Luật Giá 16/2023); xác thực thẻ hành nghề TĐV còn hạn (NĐ 78/2024); giới hạn hiệu lực Chứng thư tối đa 06 tháng; cưỡng chế SoD cấm tự lập tự duyệt. | `vnsg_conflict_entities`, `vnsg_appraiser_licenses`, `apps/api/src/cases` |
| **FR-03** | 7-Stage State Machine | Quản lý luồng tuyến tính + Return Loop 7 giai đoạn `VnsgCaseStage` với Hard Gates tại mọi bước chuyển và cảnh báo SLA Xanh/Vàng/Đỏ. | `vnsg_valuation_cases`, `vnsg_approval_logs` |
| **FR-04** | Dynamic Checklist & OCR | Sinh tự động checklist cho 5 nhóm tài sản (`REAL_ESTATE`, `MACHINERY`, `VEHICLE`, `ENTERPRISE`, `INTANGIBLE`); 5 trạng thái; AI OCR bóc tách trường cốt lõi đổ trực tiếp vào `vnsg_asset_profiles`. | `vnsg_checklist_templates`, `vnsg_case_checklist_items`, `vnsg_asset_profiles`, `apps/ai-worker` |
| **FR-05** | Offline PWA Survey | Khảo sát hiện trường hoạt động ngoại tuyến (IndexedDB + Sync Queue), GPS PostGIS Point, Canvas Watermark tọa độ+timestamp, chữ ký cảm ứng người dẫn khảo sát. | `vnsg_field_inspections`, `apps/web` |
| **FR-06** | GIS CompDB & TT 31 | Bản đồ MapLibre + PostGIS tìm TSSS theo bán kính; bắt buộc chứng cứ nguồn tin & ≥ 03 TSSS hợp lệ; phát hiện ngoại lai Z-score/IQR. | `vnsg_comparable_assets`, `apps/api/src/comparables`, `apps/ai-worker` |
| **FR-07** | No-Excel Calc Engine | Tính toán chính xác bằng `decimal.Decimal` (`ROUND_HALF_UP`) cho So sánh, Chi phí, Thu nhập/Thặng dư, NAV/DCF, Relief from Royalty/MEEM; cảnh báo tỷ lệ điều chỉnh gộp/thuần & chênh lệch giá. | `vnsg_calculation_sheets`, `apps/ai-worker/app/engines` |
| **FR-08** | Auto-Doc & 3-Tier QA | Sinh DOCX/PDF chuẩn TT 30/2024 (Zero-Reentry); Tier 1 AI Compliance Auditor; Tier 2 QC Diff & Return Loop; Tier 3 Ký số + Cấp số Chứng thư tuần tự + Mã QR Ed25519 xác thực công khai. | `vnsg_certificates`, `apps/ai-worker`, `apps/api/src/certificates` |
| **FR-09** | WORM 10-Year & TT 38 | Đóng gói lưu trữ bất biến 10 năm neo SHA-256 trên `vnsg_audit_hash_chain`; Data Flywheel nạp ngược TSSS ẩn danh vào CompDB; xuất dữ liệu báo cáo định kỳ Bộ Tài chính (TT 38/2024). | `vnsg_audit_hash_chain`, Supabase WORM Storage |
| **FR-10** | Growth, RAG & SEO | Lead Capture & Lead Scoring 100 điểm (`HOT`/`WARM`/`COLD`); RAG Chat trên `pgvector` có Prompt Firewall; Public SEO SSR/ISR, JSON-LD, Dynamic Sitemap & `robots.txt`. | `vnsg_leads`, `vnsg_knowledge_chunks`, `vnsg_seo_pages` |
| **FR-11** | `VNSG-Shield Core` | Envelope AES-256-GCM + HKDF Key Rotation; Argon2id; SHA-256 Merkle/Hash Audit Chain bất biến; Dynamic Watermark; Adaptive Security Rule Engine hot-reload qua Redis Pub/Sub. | `vnsg_security_rules`, `vnsg_security_events`, `vnsg_key_versions`, `packages/vnsg-shield` |

---

## 2. Danh mục Yêu cầu Phi chức năng (Non-Functional Requirements — NFR)

| Mã NFR | Hạng mục | Chỉ tiêu SLA / SLO định lượng | Cơ chế kiểm định tự động |
| :--- | :--- | :--- | :--- |
| **NFR-01** | Hiệu năng API & GIS | API CRUD & PostGIS p95 < **300ms**, p99 < **500ms** ở tải 500 VUs; Error rate < **1%**. | `tests/load/k6-valuos-stress.js` |
| **NFR-02** | Core Web Vitals | Public SEO & QR Portal: LCP < **2.5s**, CLS < **0.1**, INP < **200ms**. | Vercel Speed Insights & Next.js build audit |
| **NFR-03** | An toàn Số học Tài chính | 0% sai số dấu phẩy động (`Decimal` 28-digit + `NUMERIC(20,4)`). | `pytest apps/ai-worker/tests` |
| **NFR-04** | Lưu trữ Bất biến 10 năm | Khóa chống `UPDATE`/`DELETE` ở PostgreSQL Trigger + Supabase WORM Retention ≥ 3.653 ngày. | `apps/api/test/vnsg-shield.spec.ts` |
| **NFR-05** | Cô lập Multi-Tenant | 100% bảng `vnsg_*` nghiệp vụ bật PostgreSQL RLS theo `tenant_id`. | SQL Migration `0001_vnsg_extensions_rls_triggers.sql` & RLS Audit |
| **NFR-06** | Bảo mật Chủ động | Hot-reload luật bảo mật từ `vnsg_security_rules` < **5 giây** không restart; quét SAST/Trivy/Gitleaks 100% mỗi PR. | `.github/workflows/ci-cd-vnsg.yml` & `vnsg-shield.spec.ts` |
| **NFR-07** | Khả năng sẵn sàng & DR | Uptime ≥ **99.9%**, RPO ≤ **15 phút** (Supabase PITR), RTO ≤ **60 phút**. | `infra/observability/` & DR Verification Script |
| **NFR-08** | Accessibility & Tiếng Việt | Chuẩn WCAG 2.1 AA (tỷ lệ tương phản ≥ 4.5:1), Light-mode sạch, hỗ trợ dấu tiếng Việt sắc nét. | `apps/web/src/styles/tokens.css` |
