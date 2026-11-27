# VALUOS-VN — PROJECT CHARTER (ĐIỀU LỆ DỰ ÁN KHÓA CỨNG)

**Mã dự án:** `VALUOS-VN`  
**Tên đầy đủ:** Valuation Automation & Legal Unified Operating System — Vietnam  
**Kiến trúc triển khai:** B2B Multi-Tenant SaaS & B2B2C Demand Routing trên GitHub + Supabase + Render + Vercel  
**Tiền tố cô lập dữ liệu bắt buộc:** `vnsg_` (100% bảng, view, index, trigger, sequence, RLS policy)  
**Trạng thái đặc tả:** LOCKED SSOT (Agent 1 ➔ Agent 10)

---

## 1. Tuyên bố Tầm nhìn & Sứ mệnh (Vision & Mission)

- **Tầm nhìn:** Xây dựng hệ điều hành thẩm định giá chuẩn pháp lý hàng đầu Việt Nam cho doanh nghiệp thẩm định giá (TĐG) và khối định giá tài sản bảo đảm ngân hàng, thay thế hoàn toàn quy trình Excel/Word/Zalo rời rạc bằng nền tảng Compliance-by-Design, Zero-Reentry và kho dữ liệu bất biến 10 năm.
- **Sứ mệnh:**
  1. Cưỡng chế tuân thủ **Luật Giá 16/2023/QH15**, **Nghị định 78/2024/NĐ-CP** và các **Thông tư 30, 31, 32, 36, 37, 38, 42/2024/TT-BTC** ngay tại tầng Database, State Machine và Calculation Engine.
  2. Bảo vệ tài sản dữ liệu (PII khách hàng, kho tài sản so sánh CompDB, chuỗi bằng chứng pháp lý) bằng lõi bảo mật tự cập nhật **`VNSG-Shield Core`**.
  3. Chuẩn hóa 7 giai đoạn xử lý hồ sơ (`VnsgCaseStage`) cho 5 nhóm tài sản cốt lõi (`REAL_ESTATE`, `MACHINERY`, `VEHICLE`, `ENTERPRISE`, `INTANGIBLE`).

---

## 2. Mục tiêu KPI Định lượng (Measurable Production KPIs)

| Mã KPI | Chỉ số đo lường | Thực trạng Excel/Thủ công | Mục tiêu VALUOS-VN | Nguồn đo tự động trên hệ thống |
| :--- | :--- | :--- | :--- | :--- |
| **KPI-01** | Thời gian lập trọn bộ hồ sơ BĐS/PTVT/MMTB | 24 – 48 giờ công | **Giảm ≥ 65%** (≤ 6 giờ với BĐS tiêu chuẩn) | `vnsg_valuation_cases.completed_at - created_at` |
| **KPI-02** | SLA Giai đoạn 1 (`STAGE_1_INTAKE_CONTRACT`) | 4 – 24 giờ | **≤ 30 phút** (≥ 95% hồ sơ) | `vnsg_approval_logs` timestamp chuyển sang Stage 2 |
| **KPI-03** | Tỷ lệ hồ sơ lọt thiếu tài liệu bắt buộc | 12% – 18% | **0%** (Hard Gate cưỡng chế tại API/DB) | Chặn bởi `vnsg_case_checklist_items` |
| **KPI-04** | Tỷ lệ sai lệch số liệu Bảng tính – Báo cáo – Chứng thư | 5% – 10% | **0%** (Zero-Reentry + AI Compliance Auditor) | `vnsg_calculation_sheets` ➔ Auto-Doc Engine |
| **KPI-05** | Tỷ lệ vi phạm Thẻ TĐV / Xung đột lợi ích / Hạn > 6 tháng | Kiểm tra thủ công | **0%** (Hard Block Luật Giá 16/2023 & NĐ 78/2024) | Guardrails `vnsg_appraiser_licenses`, `vnsg_conflict_entities` |
| **KPI-06** | Toàn vẹn chuỗi truy vết & Lưu trữ WORM 10 năm | Lưu file rời rạc | **100%** Chứng thư neo SHA-256 Audit Chain | Cron `verifyChainIntegrity()` trên `vnsg_audit_hash_chain` |
| **KPI-07** | Hiệu năng & Độ sẵn sàng | Không có SLA | Uptime **≥ 99.9%**, API p95 **< 300ms**, LCP **< 2.5s** | Sentry + OpenTelemetry + k6 Stress Gate |

---

## 3. Khung Quyền hạn & Enum Khóa cứng xuyên suốt 10 Agents

### 3.1. 7 Giai đoạn State Machine (`VnsgCaseStage`)
1. `STAGE_1_INTAKE_CONTRACT` — Tiếp nhận, sàng lọc xung đột lợi ích, hợp đồng (SLA 30 phút)
2. `STAGE_2_CHECKLIST_OCR` — Thu thập hồ sơ động 5 nhóm tài sản, AI OCR & Hard Gate 100% tài liệu bắt buộc
3. `STAGE_3_FIELD_SURVEY` — Điều phối & Khảo sát hiện trường PWA Offline-first (GPS + Watermark + E-Signature)
4. `STAGE_4_MARKET_COMPDB` — Bản đồ GIS PostGIS, kiểm chứng nguồn tin TT 31/2024 (≥ 3 TSSS) & Outlier Detection
5. `STAGE_5_CALCULATION_AUTODOC` — No-Excel Calculation Engine chuẩn `Decimal` & Auto-Doc Zero-Reentry TT 30/2024
6. `STAGE_6_QA_SIGNING` — 3-Tier QA (AI Auditor ➔ QC Diff ➔ TĐV hành nghề & Giám đốc), Ký số, QR Verify
7. `STAGE_7_ARCHIVE_FLYWHEEL` — Bàn giao, WORM 10 năm, Data Flywheel CompDB & Báo cáo TT 38/2024

### 3.2. 5 Nhóm Tài sản (`VnsgAssetClass`)
- `REAL_ESTATE` (Thông tư 42/2024/TT-BTC)
- `MACHINERY` (Thông tư 32/2024/TT-BTC)
- `VEHICLE` (Thông tư 32/2024/TT-BTC)
- `ENTERPRISE` (Thông tư 36/2024/TT-BTC)
- `INTANGIBLE` (Thông tư 37/2024/TT-BTC)

### 3.3. 6 Vai trò RBAC Nghiệp vụ (`VnsgUserRole`)
- `CLIENT_BANK`, `CS_ADMIN`, `APPRAISER_STAFF`, `QC_MANAGER`, `LICENSED_APPRAISER`, `DIRECTOR` (cùng `SUPER_ADMIN` quản trị hạ tầng nền tảng).

---

## 4. Ranh giới Phạm vi (In-Scope vs. Out-of-Scope)

### Trong phạm vi (IN-SCOPE)
- Toàn bộ State Machine 7 giai đoạn có Hard Gates pháp lý ở tầng API và Database.
- Dynamic Checklist 5 nhóm tài sản (`PENDING | SUBMITTED | VERIFIED | REJECTED | WAIVED_BY_DIRECTOR`) và AI OCR trích xuất có cấu trúc.
- Mobile PWA khảo sát hiện trường Offline-first (`IndexedDB` + Background Sync + Canvas GPS Watermark + Signature Pad).
- Bản đồ GIS MapLibre + PostGIS tìm TSSS theo bán kính, cưỡng chế ≥ 3 TSSS có chứng cứ nguồn tin và phát hiện ngoại lai.
- Calculation Engine dùng `Decimal` tuyệt đối (So sánh, Chi phí, Thu nhập/Thặng dư, DCF/NAV, Relief from Royalty/MEEM) và Auto-Doc DOCX/PDF chuẩn TT 30/2024.
- 3-Tier QA, xác thực thẻ TĐV hành nghề NĐ 78/2024, Separation of Duties, Ký số HSM/USB Token Bridge, Cổng QR xác thực công khai.
- Lưu trữ bất biến WORM 10 năm, Data Flywheel CompDB, xuất báo cáo định kỳ Cục Quản lý giá (TT 38/2024).
- Phễu tăng trưởng B2B/B2B2C, AI Sales RAG trên `pgvector`, Lead Scoring, Public SEO Portal (SSR/ISR + JSON-LD + Dynamic Sitemap).
- Lõi bảo mật **`packages/vnsg-shield`** (AES-256-GCM Envelope Encryption, Argon2id, SHA-256 Audit Chain, Ed25519 QR Signature, Dynamic Watermark, Adaptive Security Rule Engine & Prompt Injection Firewall).

### Ngoài phạm vi (OUT-OF-SCOPE v1.0)
- Không phát hành Chứng thư hoàn toàn tự động bằng AI không có Thẩm định viên hành nghề ký duyệt (trái Luật Giá 16/2023).
- Không xây dựng ERP kế toán nội bộ hay tự xây lõi phát hành hóa đơn điện tử (chỉ tích hợp qua Webhook/API chuẩn).
- Không đóng gói ứng dụng Native App Store/Play Store (dùng PWA Offline-first cập nhật tức thì).
- Không xử lý tài sản thuộc danh mục bí mật nhà nước, quốc phòng, an ninh.
