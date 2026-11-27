# VALUOS-VN — END-TO-END USER FLOWS & 4 INTERACTION STATES

## 1. Luồng End-to-End từ Điểm chạm SEO ➔ Trial ➔ Hoàn tất 7 Giai đoạn Hồ sơ
1. **Khám phá & Chuyển đổi (Public):** Khách tìm kiếm *"checklist hồ sơ thẩm định giá bất động sản"* ➔ đọc bài chuẩn E-E-A-T ➔ tương tác AI Sales Widget ➔ nhập thông tin kích hoạt 10-Credit Trial (`POST /api/v1/public/leads` chấm điểm `HOT`/`WARM`/`COLD`).
2. **Stage 1 (`STAGE_1_INTAKE_CONTRACT`, SLA 30m):** `CS_ADMIN` nhập thông tin tài sản + MST/CCCD ➔ hệ thống chạy Conflict Check trên `vnsg_conflict_entities` ➔ xanh thì cấp `case_code`, khóa `valuation_date`, sinh Checklist tự động & Hợp đồng.
3. **Stage 2 (`STAGE_2_CHECKLIST_OCR`):** Khách/CS tải tài liệu vào từng khe Checklist ➔ AI OCR trích xuất điền vào `vnsg_asset_profiles` (highlight cam các trường confidence < 0.90) ➔ duyệt `VERIFIED`. Nút *"Chuyển Khảo sát"* mở khóa **chỉ khi 100% mục bắt buộc đạt `VERIFIED` hoặc `WAIVED_BY_DIRECTOR`**.
4. **Stage 3 (`STAGE_3_FIELD_SURVEY`):** `APPRAISER_STAFF` mở `/survey/[caseId]` trên điện thoại (hoạt động cả khi mất sóng) ➔ Check-in GPS ➔ Chụp ≥ 3 ảnh góc có Watermark ➔ Thu chữ ký người dẫn ➔ Background Sync đẩy lên `vnsg_field_inspections`.
5. **Stage 4 (`STAGE_4_MARKET_COMPDB`):** Mở MapLibre GIS tìm TSSS theo bán kính PostGIS ➔ đính kèm bằng chứng nguồn tin TT 31/2024 ➔ đủ ≥ 03 TSSS hợp lệ mới mở khóa Stage 5.
6. **Stage 5 (`STAGE_5_CALCULATION_AUTODOC`):** Chạy Calculation Engine `Decimal` ➔ nếu tổng điều chỉnh gộp > 30% hoặc thuần > 15% hoặc Outlier ➔ bật cảnh báo đỏ bắt buộc giải trình ≥ 50 ký tự ➔ Chốt giá ➔ Sinh DOCX/PDF TT 30/2024 Zero-Reentry.
7. **Stage 6 (`STAGE_6_QA_SIGNING`):** Tier 1 AI Auditor quét chéo số liệu ➔ Tier 2 `QC_MANAGER` (khác người lập) duyệt hoặc Return Loop ➔ Tier 3 `LICENSED_APPRAISER` (kiểm tra thẻ còn hạn NĐ 78/2024 + MFA) & `DIRECTOR` ký số ➔ Cấp số Chứng thư (hiệu lực ≤ 6 tháng) + QR Ed25519.
8. **Stage 7 (`STAGE_7_ARCHIVE_FLYWHEEL`):** Đóng gói WORM 10 năm neo SHA-256 trên `vnsg_audit_hash_chain`, nạp ngược TSSS ẩn danh vào CompDB, cập nhật sổ TT 38/2024.

---

## 2. Đặc tả Bắt buộc 4 Trạng thái Tương tác UI (Interactive States Matrix)

| Màn hình | 1. Empty State | 2. Loading Skeleton | 3. Legal / Validation Error | 4. Success State |
| :--- | :--- | :--- | :--- | :--- |
| **Kanban + SLA Heatmap** | Minh họa sạch + Nút *"Tạo hồ sơ đầu tiên"* (kèm thanh kiểm tra Conflict Check). | 7 cột shimmer skeleton giữ đúng chiều cao thẻ chống CLS (`CLS < 0.1`). | Banner đỏ hiển thị mã lỗi (`CONFLICT_OF_INTEREST_BLOCKED`), ẩn số CCCD nhạy cảm, nút *"Xem quy định Luật Giá 16/2023"*. | Toast xanh + cập nhật thẻ hồ sơ & đếm SLA tức thì không reload trang. |
| **Split-Screen Workspace** | Khung trái: *"Chọn 1 hạng mục Checklist bên phải để xem tài liệu kèm Watermark"*. | Split skeleton 50/50 cho PDF viewer + 6 dòng Checklist + Bảng điều chỉnh. | Thanh cảnh báo cố định gắn mã pháp lý (`CHECKLIST_HARD_GATE_BLOCKED`, `ADJUSTMENT_GROSS_EXCEEDED`), khóa cứng nút chuyển bước & liệt kê chính xác mục thiếu. | Huy hiệu xanh `VERIFIED` / `CALCULATION LOCKED`, tự mở khóa bước kế tiếp kèm mã băm Audit. |
| **Map-First TSSS Selector** | Thông báo *"Chưa có TSSS trong bán kính 2km — thử mở rộng 5km hoặc thêm mới"*. | Khung bản đồ shimmer + danh sách 3 thẻ TSSS skeleton. | Khóa nút chốt Stage 4 với thông báo *"Cần tối thiểu 03 TSSS có đủ chứng cứ nguồn tin theo TT 31/2024 (hiện có X/3)"*. | Marker xanh lá trên MapLibre + huy hiệu *"Đạt chuẩn TT 31/2024 — Sẵn sàng tính giá"*. |
| **Mobile Field PWA** | Hướng dẫn 3 bước: Check-in GPS ➔ Chụp ≥ 3 góc ảnh ➔ Ký biên bản. | Skeleton thẻ GPS + lưới 3 ô camera. | Cảnh báo cam/đỏ nếu chưa cấp quyền GPS, sai số > 100m hoặc thiếu chữ ký người dẫn khảo sát. | Huy hiệu *"Đã lưu Offline an toàn (SHA-256)"* ➔ tự chuyển *"Đã đồng bộ máy chủ"* khi có mạng. |
| **QR Public Verify & AI Chat** | Ô nhập mã Chứng thư hoặc nút Quét QR + gợi ý 4 câu hỏi nhanh ở AI Chat. | Thẻ xác thực skeleton 4 dòng + dấu ba chấm AI đang tra cứu văn bản 2024. | Thẻ đỏ cảnh báo *"CHỨNG THƯ KHÔNG HỢP LỆ HOẶC CÓ DẤU HIỆU GIẢ MẠO"* / *"HẾT HIỆU LỰC (> 6 THÁNG)"*; AI chặn Prompt Injection trả cảnh báo an toàn. | Huy hiệu xanh *"CHỨNG THƯ HỢP LỆ — ĐÃ XÁC THỰC ED25519"* kèm mã băm rút gọn & thông tin công ty phát hành. |
