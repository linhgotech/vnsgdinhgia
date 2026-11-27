# VALUOS-VN — USER PERSONAS, RBAC & SEPARATION OF DUTIES (SoD)

**Kế thừa từ:** `docs/pm/01-project-charter.md`  
**Vai trò RBAC khóa cứng (`VnsgUserRole`):** `CLIENT_BANK`, `CS_ADMIN`, `APPRAISER_STAFF`, `QC_MANAGER`, `LICENSED_APPRAISER`, `DIRECTOR`, `SUPER_ADMIN`

---

## 1. Hồ sơ 6 User Personas Nghiệp vụ (Đa chiều)

### Persona 1 — `CLIENT_BANK`: Cán bộ Tín dụng Ngân hàng / Khách hàng DN & Cá nhân
- **Bối cảnh thực tế:** 25–45 tuổi, xử lý 5–30 hồ sơ tài sản bảo đảm/tháng tại Ngân hàng thương mại hoặc chủ doanh nghiệp cần định giá góp vốn/M&A.
- **Nỗi đau (Pain Points):**
  - Gửi hồ sơ rời rạc qua Zalo/Email bị trôi tin, không biết thiếu giấy tờ nào đến sát ngày giải ngân.
  - Không theo dõi được tiến độ khảo sát thực tế; lo ngại Chứng thư giả mạo hoặc sai lệch số thửa/tờ bản đồ.
- **Hành vi & Thiết bị:** Laptop ngân hàng (Client Portal / Bank Open API LOS) + Smartphone quét mã QR xác thực Chứng thư.
- **KPI cá nhân:** Tỷ lệ giải ngân đúng hạn ≥ 98%; thời gian nhận Chứng thư chuẩn pháp lý ≤ 48h.

### Persona 2 — `CS_ADMIN`: Chuyên viên Dịch vụ Khách hàng / Điều phối viên
- **Bối cảnh thực tế:** 22–32 tuổi, tiếp nhận 20–50 yêu cầu thẩm định/ngày, quản lý hợp đồng, điều phối lịch khảo sát.
- **Nỗi đau (Pain Points):**
  - Gõ tay lại thông tin Sổ đỏ/ĐKKD vào Hợp đồng và nhắc khách bổ sung giấy tờ thủ công.
  - Không có cảnh báo sớm khi hồ sơ có xung đột lợi ích hoặc chuyên viên bị quá tải.
- **Hành vi & Thiết bị:** Desktop 2 màn hình (Kanban + SLA Heatmap), thao tác tốc độ cao.
- **KPI cá nhân:** 100% hồ sơ hoàn tất Stage 1 trong **≤ 30 phút**; 0% hồ sơ vi phạm Conflict Check.

### Persona 3 — `APPRAISER_STAFF`: Chuyên viên Thẩm định giá & Khảo sát Hiện trường
- **Bối cảnh thực tế:** 23–35 tuổi, dành 40–50% thời gian đi khảo sát hiện trường và 50% phân tích thị trường, lập báo cáo.
- **Nỗi đau (Pain Points):**
  - Mất sóng 4G ở tầng hầm/vùng ven làm mất ảnh hoặc phải tự ghép tọa độ GPS vào Word.
  - Tốn hàng giờ tìm kiếm 03 Tài sản so sánh (TSSS) có đủ chứng cứ nguồn tin theo TT 31/2024; dễ gãy công thức Excel khi điều chỉnh nhiều tiêu chí.
- **Hành vi & Thiết bị:** Smartphone 4G/Offline (Mobile Field PWA) + Laptop văn phòng (Split-Screen Workspace & MapLibre GIS).
- **KPI cá nhân:** Năng suất ≥ 25 hồ sơ/tháng; tỷ lệ bị QC trả lại < 5%.

### Persona 4 — `QC_MANAGER`: Trưởng phòng Nghiệp vụ / Kiểm soát Chất lượng (Tier 2)
- **Bối cảnh thực tế:** 30–45 tuổi, kiểm duyệt 10–25 bộ Báo cáo/Chứng thư mỗi ngày.
- **Nỗi đau (Pain Points):**
  - Rà soát thủ công file Word 40 trang để tìm lỗi lệch số liệu, sai tỷ lệ điều chỉnh hay trích dẫn văn bản hết hiệu lực (như TT 126/2015 thay vì hệ TT 2024).
  - Khó theo dõi lịch sử sửa đổi giữa các phiên bản khi trả hồ sơ cho chuyên viên sửa lại.
- **Hành vi & Thiết bị:** Màn hình lớn, sử dụng Diff View, cảnh báo AI Auditor Tier 1 và SLA Heatmap.
- **KPI cá nhân:** 0% sai sót số học/pháp lý lọt qua Tier 2; thời gian duyệt QC ≤ 2 giờ/hồ sơ.

### Persona 5 — `LICENSED_APPRAISER`: Thẩm định viên về giá Hành nghề (Tier 3)
- **Bối cảnh thực tế:** Có Số thẻ Thẩm định viên về giá do Bộ Tài chính cấp và đăng ký hành nghề hợp lệ theo Nghị định 78/2024/NĐ-CP; chịu trách nhiệm pháp lý trực tiếp trên Chứng thư.
- **Nỗi đau (Pain Points):**
  - Áp lực rủi ro pháp lý cao nếu ký nhầm hồ sơ thiếu bằng chứng TSSS (TT 31/2024), sai thời điểm thẩm định hoặc thẻ hết hạn đăng ký hành nghề.
- **Hành vi & Thiết bị:** Desktop/Tablet + Ký số USB Token / Cloud HSM + TOTP MFA bắt buộc.
- **KPI cá nhân:** 100% Chứng thư hợp pháp, chịu được thanh tra Cục Quản lý giá trong 10 năm.

### Persona 6 — `DIRECTOR`: Giám đốc / Đại diện Pháp luật Doanh nghiệp TĐG (Tier 3 & Governance)
- **Bối cảnh thực tế:** 35–55 tuổi, điều hành doanh nghiệp TĐG, chịu trách nhiệm trước pháp luật về tổ chức hành nghề, lưu trữ 10 năm và báo cáo định kỳ Bộ Tài chính (TT 38/2024).
- **Nỗi đau (Pain Points):**
  - Lo ngại thất thoát kho giá thị trường CompDB và dữ liệu khách hàng khi nhân sự nghỉ việc.
  - Mất nhiều ngày cuối kỳ tổng hợp sổ hợp đồng/chứng thư nộp Cục Quản lý giá.
- **Hành vi & Thiết bị:** Executive Dashboard (SLA, Doanh thu, Cảnh báo bảo mật `VNSG-Shield`), Ký số phát hành, TOTP MFA bắt buộc.
- **KPI cá nhân:** Tăng trưởng biên lợi nhuận, 0 vi phạm thanh tra BTC, 100% bảo toàn tài sản dữ liệu.

---

## 2. Ma trận Phân quyền RBAC & Tách biệt Trách nhiệm (Separation of Duties — SoD)

| Hành động / Endpoint Nghiệp vụ | `CLIENT_BANK` | `CS_ADMIN` | `APPRAISER_STAFF` | `QC_MANAGER` | `LICENSED_APPRAISER` | `DIRECTOR` | Ràng buộc SoD / Pháp lý cứng |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Khởi tạo Case & Conflict Check (Stage 1) | Tạo yêu cầu | **Full** | Xem | Xem | Xem | **Full** | Khóa cứng nếu trùng `vnsg_conflict_entities` (Luật Giá 16/2023) |
| Tải chứng từ vào khe Checklist (Stage 2) | **Upload** | **Upload** | **Upload** | Xem | Xem | Xem | Gắn Dynamic Watermark khi xem trước |
| Duyệt / Từ chối khe Checklist (`VERIFIED`/`REJECTED`) | ❌ | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | Yêu cầu xác nhận trường OCR confidence < 0.90 |
| Miễn trừ tài liệu (`WAIVED_BY_DIRECTOR`) | ❌ | ❌ | ❌ | ❌ | ❌ | **Yes (MFA)** | Chỉ áp dụng cho mục `allow_director_waiver = true`; ghi Audit Chain |
| Thực hiện Khảo sát hiện trường GPS/PWA (Stage 3) | ❌ | Điều phối | **Full** | Xem | Xem | Xem | Cưỡng chế tọa độ PostGIS + Watermark + chữ ký người dẫn |
| Thêm TSSS & chạy Calculation Engine (Stage 4–5) | ❌ | ❌ | **Full** | Xem/Comment | Xem/Comment | Xem | Cưỡng chế ≥ 03 TSSS có chứng cứ TT 31/2024; tính bằng `Decimal` |
| Duyệt QA Tier 2 (`QC_APPROVED` / `RETURNED`) | ❌ | ❌ | ❌ | **Full** | **Full** | **Full** | **SoD-01:** Cấm `actor_id == case.assigned_appraiser_id` |
| Ký chuyên môn Thẩm định viên (Tier 3A) | ❌ | ❌ | ❌ | ❌ | **Full (MFA)** | Chỉ nếu có Thẻ | **SoD-02 & NĐ 78/2024:** Bắt buộc `vnsg_appraiser_licenses.status == 'ACTIVE'` & còn hạn; cấm tự lập tự ký |
| Ký Đại diện Pháp luật & Phát hành Chứng thư (Tier 3B) | ❌ | ❌ | ❌ | ❌ | ❌ | **Full (MFA)** | Khóa cứng `expiry_date <= valuation_date + 6 months` (Luật Giá 16/2023) |
| Xuất báo cáo định kỳ TT 38/2024 & Quản trị `VNSG-Shield` | ❌ | ❌ | ❌ | Xem | Xem | **Full (MFA)** | Ghi nhận đầy đủ vào `vnsg_audit_hash_chain` |
