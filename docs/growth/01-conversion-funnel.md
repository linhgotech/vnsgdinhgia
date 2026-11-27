# VALUOS-VN — PHỄU CHUYỂN ĐỔI SỐ B2B SAAS & B2B2C

**Kế thừa từ:** `docs/pm/04-tco-infra-plan.md`, `docs/ba/01-personas-rbac.md`  
**Mô hình tăng trưởng lõi:** Trial-Led B2B SaaS (**14 ngày + 10 Credit Hồ sơ miễn phí**) kết hợp B2B2C Demand Routing.

---

## 1. Kiến trúc Phễu Kép (Dual-Track Conversion Funnel)

### Track A: B2B SaaS (Công ty Thẩm định giá & Khối Định giá Ngân hàng)
1. **TOFU (Organic SEO & Công cụ miễn phí):** Khách truy cập từ các bài viết Luật Giá 16/2023, Checklist 5 nhóm tài sản, hoặc Công cụ tính tỷ lệ điều chỉnh TT 42.
2. **MOFU (AI Business Chat 24/7 & Lead Capture):** AI phân luồng theo phân khúc (`APPRAISAL_FIRM` | `BANK`), giải đáp pháp lý chính xác kèm trích dẫn Thông tư 2024 và xử lý từ chối (Excel, Bảo mật).
3. **BOFU (10-Credit Self-Serve Trial / Demo 1-1):** Khách đăng ký bằng Email + SĐT/Zalo + MST ➔ nhận ngay workspace dùng thử **10 Credit** (gồm OCR, Checklist, Bảng tính `Decimal` và Auto-Doc có Watermark `VALUOS-VN TRIAL — KHÔNG GIÁ TRỊ PHÁP LÝ`).
4. **PQL Trigger (Aha! Moment):** Ngay khi tài khoản Trial chạy OCR + hoàn thành **≥ 2 hồ sơ nháp** ➔ cộng +25 điểm Behavioral Score ➔ nâng hạng `HOT` ➔ Smart Handover cho Account Executive chốt hợp đồng Starter/Growth/Enterprise.

### Track B: B2B2C Demand Routing (Cá nhân / Doanh nghiệp cần thuê thẩm định)
1. Khách hàng tìm kiếm dịch vụ thẩm định tài sản ➔ AI thu thập loại tài sản (1 trong 5 nhóm `VnsgAssetClass`), tỉnh/thành phố, mục đích và cấp sẵn Checklist chuẩn 2024.
2. Ghi nhận Lead phân khúc `ASSET_OWNER` vào `vnsg_leads` ➔ điều phối tới các Công ty TĐG trả phí gói Growth/Enterprise theo khu vực địa lý, tạo động cơ giữ chân SaaS bền vững.

---

## 2. Gói cước SaaS & Ma trận Qualification

| Gói dịch vụ | Đối tượng | Giá niêm yết (VNĐ/tháng) | Hạn mức & Tính năng cốt lõi |
| :--- | :--- | :---: | :--- |
| **Free Trial** | Công ty TĐG đánh giá | **0** (14 ngày) | 10 Credit hồ sơ, 3 User, Watermark Trial |
| **Starter** | Công ty TĐG < 10 nhân sự | **4.900.000** | 80 hồ sơ/tháng, 10 User, BĐS/MMTB/PTVT, WORM 10 năm |
| **Growth** | Công ty TĐG 10–40 nhân sự | **7.900.000** | 200 hồ sơ/tháng, 30 User, đủ 5 nhóm TS, Báo cáo TT 38/2024, Nhận B2B2C Leads |
| **Enterprise / Bank** | Công ty đa chi nhánh / Ngân hàng | **Từ 18.000.000** | Unlimited Users, 600+ HS/tháng, Bank Open API HMAC-SHA256, Custom HSM, Dedicated SLA |

---

## 3. Quy trình Smart Handover & Webhook Đồng bộ `vnsg_leads`

- **HOT (75–100 điểm):** SLA phản hồi **≤ 5 phút**. `apps/api` ký HMAC-SHA256 gửi payload JSON tới kênh CRM/Telegram của Senior AE kèm tóm tắt AI (pain points, số hồ sơ/tháng, số thẻ TĐV, gói đề xuất).
- **WARM (40–74 điểm):** SLA **≤ 2 giờ**. Gửi tài liệu cá nhân hóa theo loại tài sản và lịch nhắc Demo ngày T+1, T+3, T+7.
- **COLD (0–39 điểm):** Nuôi dưỡng tự động qua bản tin cập nhật pháp lý Bộ Tài chính & công cụ miễn phí.
