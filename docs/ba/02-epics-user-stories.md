# VALUOS-VN — EPICS & USER STORIES CATALOG

**Phạm vi bao phủ:** Toàn bộ 7 giai đoạn `VnsgCaseStage`, 5 nhóm tài sản `VnsgAssetClass`, 6 vai trò RBAC và lõi bảo mật `VNSG-Shield Core`.

---

## Epic 1: Tiếp nhận, Sàng lọc Xung đột Lợi ích & Hợp đồng (`STAGE_1_INTAKE_CONTRACT`)
- **US-101 [Must]:** *As a* `CS_ADMIN` (hoặc `CLIENT_BANK`), *I want* khởi tạo hồ sơ thẩm định giá mới với `asset_class`, `valuation_purpose`, `valuation_date` và danh sách bên liên quan (khách hàng, chủ tài sản, người đại diện), *So that* hệ thống cấp `case_code` duy nhất và tự theo dõi SLA 30 phút.
- **US-102 [Must]:** *As a* `CS_ADMIN`, *I want* hệ thống tự động đối chiếu toàn bộ MST/CCCD/ĐKKD của các bên liên quan với `vnsg_conflict_entities` trước khi lưu hồ sơ, *So that* chặn cứng các trường hợp xung đột lợi ích theo Luật Giá 16/2023/QH15.
- **US-103 [Must]:** *As a* `CS_ADMIN`, *I want* sinh tự động Dynamic Checklist từ `vnsg_checklist_templates`, xuất Báo giá & Hợp đồng dịch vụ TĐG kế thừa 100% thông tin tiếp nhận và khóa `valuation_date`, *So that* chuyển hồ sơ sang Stage 2 trong dưới 30 phút.

## Epic 2: Thu thập Hồ sơ Động 5 Nhóm Tài sản, AI OCR & Hard Gate (`STAGE_2_CHECKLIST_OCR`)
- **US-201 [Must]:** *As a* `CS_ADMIN` / `CLIENT_BANK`, *I want* tải PDF/ảnh vào từng khe Checklist tương ứng cho 5 nhóm tài sản (`REAL_ESTATE`, `MACHINERY`, `VEHICLE`, `ENTERPRISE`, `INTANGIBLE`), *So that* mỗi chứng từ gắn chặt với 1 trong 5 trạng thái `PENDING | SUBMITTED | VERIFIED | REJECTED | WAIVED_BY_DIRECTOR`.
- **US-202 [Must]:** *As an* `APPRAISER_STAFF`, *I want* AI OCR Worker tự động bóc tách trường cốt lõi (Số phát hành/thửa/diện tích Sổ đỏ; Model/Serial/Nguyên giá MMTB; Biển số/Số khung/Hạn đăng kiểm PTVT; MST/Vốn điều lệ/BCTC Doanh nghiệp; Số văn bằng/Hạn bảo hộ TSVH) điền thẳng vào `vnsg_asset_profiles`, *So that* loại bỏ hoàn toàn nhập liệu lặp lại (Zero-Reentry).
- **US-203 [Must]:** *As a* `DIRECTOR`, *I want* hệ thống chặn cứng chuyển sang `STAGE_3_FIELD_SURVEY` khi còn mục `is_mandatory = true` chưa `VERIFIED`, đồng thời chỉ cho phép tôi dùng `WAIVED_BY_DIRECTOR` (có MFA + lý do bắt buộc) với các mục điều kiện được phép miễn trừ (`allow_director_waiver = true`), *So that* đảm bảo tuân thủ pháp lý và lưu vết Audit Chain.

## Epic 3: Điều phối & Khảo sát Hiện trường Offline PWA (`STAGE_3_FIELD_SURVEY`)
- **US-301 [Should]:** *As a* `CS_ADMIN`, *I want* điều phối chuyên viên khảo sát theo khu vực, chuyên môn nhóm tài sản và tải hồ sơ đang mở, *So that* tối ưu tốc độ khảo sát hiện trường.
- **US-302 [Must]:** *As an* `APPRAISER_STAFF`, *I want* dùng Mobile PWA hoạt động ngoại tuyến (IndexedDB) để Check-in tọa độ GPS thực tế (`PostGIS Point`), chụp tối thiểu bộ ảnh góc bắt buộc đóng Watermark tọa độ + thời gian lên ảnh gốc và thu chữ ký cảm ứng người dẫn khảo sát tại chỗ, *So that* hoàn thiện Biên bản khảo sát chống giả mạo và tự đồng bộ khi có mạng.

## Epic 4: Bản đồ GIS PostGIS CompDB & Kiểm chứng Thị trường TT 31/2024 (`STAGE_4_MARKET_COMPDB`)
- **US-401 [Must]:** *As an* `APPRAISER_STAFF`, *I want* tìm kiếm Tài sản so sánh (TSSS) trên bản đồ MapLibre theo bán kính từ `vnsg_comparable_assets` (PostGIS `ST_DWithin`) và đưa trực tiếp vào hồ sơ, *So that* tận dụng tri thức giá đã tích lũy của công ty.
- **US-402 [Must]:** *As an* `APPRAISER_STAFF`, *I want* đính kèm bắt buộc chứng cứ nguồn tin (ảnh chụp/URL/phiếu khảo sát/tọa độ) cho từng TSSS và chạy phát hiện ngoại lai (Outlier Detection Z-score/IQR), *So that* tuân thủ TT 31/2024/TT-BTC và chỉ mở khóa Stage 5 khi đạt ≥ 03 TSSS hợp lệ.

## Epic 5: No-Excel Calculation Engine & Auto-Doc Zero-Reentry (`STAGE_5_CALCULATION_AUTODOC`)
- **US-501 [Must]:** *As an* `APPRAISER_STAFF`, *I want* tính giá trên Calculation Engine chuẩn `Decimal` cho 5 nhóm tài sản (So sánh, Chi phí, Thu nhập, Thặng dư, NAV, FCFF/FCFE, Multiples, Relief from Royalty, MEEM) có cảnh báo đỏ khi tỷ lệ điều chỉnh gộp/thuần hoặc chênh lệch mức giá chỉ dẫn vượt ngưỡng, *So that* loại bỏ 100% sai số công thức Excel.
- **US-502 [Must]:** *As an* `APPRAISER_STAFF`, *I want* chốt bảng tính bất biến (`vnsg_calculation_sheets`) và tự động sinh Báo cáo kết quả TĐG + Chứng thư TĐG (DOCX & PDF) chuẩn Thông tư 30/2024/TT-BTC kế thừa 100% số liệu, *So that* không còn lỗi copy-paste.

## Epic 6: Kiểm soát Chất lượng 3 Tầng, Ký số & Xác thực QR (`STAGE_6_QA_SIGNING`)
- **US-601 [Must]:** *As an* `APPRAISER_STAFF`, *I want* chạy AI Compliance Auditor (Tier 1) rà soát chéo số liệu giữa hồ sơ – bảng tính – dự thảo Chứng thư và kiểm tra trích dẫn pháp lý, *So that* xử lý mọi mâu thuẫn trước khi trình QC.
- **US-602 [Must]:** *As a* `QC_MANAGER`, *I want* xem Diff giữa các phiên bản và duyệt hoặc trả hồ sơ (Return Loop) kèm ghi chú nội tuyến ở Tier 2, *So that* đảm bảo tính độc lập (SoD: cấm tự duyệt hồ sơ mình lập).
- **US-603 [Must]:** *As a* `LICENSED_APPRAISER` & `DIRECTOR`, *I want* hệ thống xác thực thẻ TĐV hành nghề còn hiệu lực trong `vnsg_appraiser_licenses` (NĐ 78/2024), giới hạn hiệu lực Chứng thư tối đa 06 tháng (Luật Giá 16/2023), ký số, cấp số Chứng thư tuần tự và gắn mã QR Ed25519 xác thực công khai, *So that* phát hành Chứng thư hợp pháp chống làm giả.

## Epic 7: Lưu trữ Bất biến 10 năm, Data Flywheel & Báo cáo TT 38/2024 (`STAGE_7_ARCHIVE_FLYWHEEL`)
- **US-701 [Must]:** *As a* `CS_ADMIN` / `DIRECTOR`, *I want* bàn giao Chứng thư điện tử, đóng gói toàn bộ hồ sơ vào kho WORM 10 năm neo SHA-256 trên `vnsg_audit_hash_chain`, nạp ngược TSSS đã ẩn danh vào CompDB và xuất dữ liệu báo cáo định kỳ Bộ Tài chính theo TT 38/2024/TT-BTC, *So that* hoàn thiện vòng đời tuân thủ 10 năm.

## Epic 8: Tăng trưởng B2B/B2B2C, AI Sales RAG & SEO Portal
- **US-801 [Must]:** *As a* khách truy cập mục tiêu, *I want* tra cứu hướng dẫn pháp lý/checklist chuẩn SEO, trao đổi với AI Sales Chat 24/7 và đăng ký dùng thử 10 Credit kèm chấm điểm Lead tự động vào `vnsg_leads`, *So that* nhanh chóng chuyển đổi thành khách hàng SaaS hoặc nhận kết nối dịch vụ TĐG.

## Epic 9: Bảo mật Cấp cao & Tự cập nhật (`VNSG-Shield Core`)
- **US-901 [Must]:** *As a* `DIRECTOR` / Security Officer, *I want* mã hóa Envelope AES-256-GCM + HKDF Key Rotation cho dữ liệu nhạy cảm, Dynamic Watermark trên trình xem tài liệu, chuỗi băm SHA-256 chống xóa sửa, chặn Prompt Injection và hot-reload luật bảo mật từ `vnsg_security_rules` qua Redis Pub/Sub, *So that* bảo vệ tuyệt đối tài sản dữ liệu Multi-tenant.
