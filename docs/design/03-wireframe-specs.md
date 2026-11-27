# VALUOS-VN — WIREFRAME SPECS CHO 4 MÀN HÌNH HẠT NHÂN

**Phong cách chủ đạo:** Light-mode tài chính pháp lý hiện đại, bề mặt nền sáng sạch (`#F8FAFC` / `#FFFFFF`), chữ độ tương phản cao (`#0F172A`, tỷ lệ tương phản ≥ 12:1, vượt chuẩn WCAG AA), viền tinh tế (`#E2E8F0`), không sử dụng hiệu ứng rườm rà gây phân tán khi đọc số liệu hàng trăm tỷ đồng.

---

## Wireframe 1: Kanban + SLA Heatmap Dashboard (`/dashboard`)
- **Top Bar (64px):** Logo VALUOS-VN | Bộ lọc Nhóm tài sản (`5 VnsgAssetClass`), Chuyên viên, Mức SLA (`Tất cả` | `Đúng hạn` | `Cảnh báo <20%` | `Quá hạn`) | Nút CTA `+ Tạo hồ sơ mới` (`#0F4C81`).
- **SLA Heatmap Strip (84px):** 4 KPI cards nằm ngang:
  1. Tổng hồ sơ đang xử lý & phân bố theo giai đoạn.
  2. Tỷ lệ đạt SLA Stage 1 (≤ 30 phút).
  3. Điểm nghẽn hiện tại (cột có nhiều hồ sơ Vàng/Đỏ nhất — highlight bằng pill cảnh báo).
  4. Chứng thư sắp hết hạn hiệu lực 06 tháng.
- **Kanban Board (7 cột cuộn ngang có Sticky Header):** Mỗi cột hiển thị tên giai đoạn, số lượng hồ sơ, thanh viền màu trên cùng; mỗi thẻ Case Card gồm: `case_code`, Badge nhóm tài sản, Tên tài sản rút gọn, Đồng hồ SLA (Xanh `#15803D` / Vàng `#B45309` / Đỏ `#B91C1C`), Avatar chuyên viên, và nhãn điểm nghẽn (VD: `Thiếu 1/3 mục bắt buộc`, `Chờ QC Tier 2`).

## Wireframe 2: Split-Screen Valuation Workspace (`/cases/[id]`)
- **Workspace Header (60px):** Breadcrumb `Dashboard / VNSG-2026-XXXX` | Stepper 7 giai đoạn trực quan | Trạng thái SLA | Nút hành động chính *"Chuyển sang giai đoạn tiếp theo"* (tự khóa `disabled` kèm Tooltip Hard Gate nếu chưa đủ điều kiện pháp lý).
- **Split Pane 48% Trái / 52% Phải (Resizable trên Desktop, Tab chuyển trên Tablet):**
  - **Pane Trái — Secure Document Viewer:** Thanh công cụ Zoom (`50%–200%`), Xoay 90°, Đổi trang, Tải file mới; vùng hiển thị PDF/Ảnh có lớp phủ **Dynamic Watermark SVG lặp chéo 30°** chứa `user_id | IP | YYYY-MM-DD HH:mm:ss` (`pointer-events: none; user-select: none`).
  - **Pane Phải — Tabbed Compliance Engine:**
    - *Tab 1 — Checklist Động (5 trạng thái):* Nhóm Bắt buộc (`is_mandatory = true`, khóa đỏ nếu chưa đạt) và nhóm Điều kiện; nút `Duyệt VERIFIED`, `Từ chối REJECTED`, nút `Miễn trừ Giám đốc` (chỉ hiển thị cho `DIRECTOR` khi `allow_director_waiver = true`, mở Modal nhập lý do ≥ 15 ký tự + mã MFA TOTP).
    - *Tab 2 — Hồ sơ OCR (Zero-Reentry):* Hiển thị cặp key-value đã bóc tách kèm điểm tin cậy (`confidence`); trường `< 0.90` có viền cam `#D97706` bắt buộc xác nhận.
    - *Tab 3 — Bảng tính No-Excel:* Lưới bảng tính so sánh 3+ TSSS với cột Giá giao dịch, các yếu tố điều chỉnh (%), Tổng điều chỉnh gộp, Điều chỉnh thuần, Đơn giá chỉ dẫn (VNĐ/m²); thanh cảnh báo đỏ tức thì nếu vượt ngưỡng TT 32/42/2024 + ô bắt buộc giải trình ≥ 50 ký tự.
    - *Tab 4 — AI Copilot & 3-Tier QA:* Kết quả kiểm tra tự động của Tier 1 AI Auditor, danh sách lỗi lệch số liệu/trích dẫn, Diff View cho Tier 2 QC và bảng xác thực Thẻ TĐV + Ký số Tier 3.

## Wireframe 3: Map-First Comparable Selector (`ComparableMap`)
- **Bố cục 60% Bản đồ MapLibre GL / 40% Panel TSSS:**
  - Bản đồ vẽ vòng tròn bán kính PostGIS (`500m / 1km / 3km / 5km`) quanh ghim đỏ Tài sản thẩm định; các ghim xanh là TSSS trong `vnsg_comparable_assets`.
  - Click hoặc kéo-thả TSSS vào danh sách *"TSSS đã chọn cho hồ sơ (X/3 tối thiểu TT 31/2024)"*.
  - Mỗi thẻ TSSS đã chọn hiển thị trạng thái chứng cứ nguồn tin (`Có ảnh chụp/URL/Phiếu khảo sát` — xanh / `Thiếu chứng cứ` — đỏ khóa chuyển bước) và cờ `OUTLIER` nếu lệch phân bố Z-score/IQR.

## Wireframe 4: Public Landing, QR Verify & AI Sales Chat Widget (`/`, `/verify/[code]`)
- **Public Landing (`/`):** Header gọn (Giải pháp, Pháp lý 2024, Checklist 5 nhóm TS, Xác thực QR, Nút *"Dùng thử 10 Credit"*) ➔ Hero Light-mode sạch nhấn mạnh tuân thủ Luật Giá 16/2023 & giảm ≥ 65% thời gian ➔ Khối 7 giai đoạn & `VNSG-Shield Core` ➔ Bảng giá minh bạch ➔ FAQ chuẩn Schema ➔ Floating AI Sales Chat Widget góc dưới phải (tích hợp Quick Replies 4 luồng + Form Lead Capture đồng bộ `POST /api/v1/public/leads`).
- **QR Verify (`/verify/[code]`):** Thẻ chứng thực căn giữa độ tương phản cao, hiển thị kết quả trong < 3 giây: Huy hiệu Hợp lệ/Hết hạn/Giả mạo, Số chứng thư, Đơn vị phát hành, Ngày thẩm định, Ngày hết hạn (≤ 6 tháng), Tên TĐV ký, Mã băm SHA-256 rút gọn.
