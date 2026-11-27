# VALUOS-VN — INFORMATION ARCHITECTURE (3 BỀ MẶT ĐỘC LẬP)

**Nguyên tắc:** Tách biệt hoàn toàn vùng Public SEO/QR Verify khỏi vùng SaaS Workspace nội bộ và Mobile PWA hiện trường, đồng bộ tuyệt đối với `docs/seo/02-url-sitemap-blueprint.md` và 6 vai trò RBAC của `docs/ba/01-personas-rbac.md`.

---

## 1. Bề mặt A: Public SEO, Growth & QR Verification Portal (`(public)`)
- `/` — Trang chủ giới thiệu VALUOS-VN, ma trận tuân thủ Luật Giá 16/2023 & Hệ TT 2024, bảng giá, CTA 10-Credit Trial và Widget AI Sales Chat 24/7 nổi góc phải.
- `/phan-mem-tham-dinh-gia` — Trang Pillar sản phẩm theo phân khúc (Công ty TĐG, Ngân hàng).
- `/phap-ly-tham-dinh-gia/[slug]` — Thư viện pháp lý E-E-A-T có tác giả TĐV hành nghề.
- `/checklist-ho-so/[assetSlug]` — Checklist tương tác 5 nhóm tài sản.
- `/verify` — Trang tra cứu mã Chứng thư (Indexable).
- `/verify/[code]` — Màn hình kết quả xác thực Chứng thư QR Ed25519 trong 3 giây (`noindex, nofollow`).

## 2. Bề mặt B: Web Workspace Nội bộ Công ty TĐG (`(workspace)`)
- `/dashboard` — Kanban 7 giai đoạn `VnsgCaseStage` + SLA Heatmap (Xanh / Vàng < 20% / Đỏ quá hạn) + Thẻ cảnh báo điểm nghẽn.
- `/cases/[id]` — Split-Screen Valuation Workspace:
  - Nửa trái: Trình xem tài liệu PDF/Ảnh (Zoom/Xoay) phủ **Dynamic Watermark** (`user_id | IP | timestamp`).
  - Nửa phải: Tab Dynamic Checklist 5 trạng thái (Hard Gate lock), Tab GIS Bản đồ TSSS (MapLibre + PostGIS), Tab No-Excel Calculation Engine realtime, Thanh bên AI Compliance Copilot (Tier 1 Audit & QA Diff).
- `/portal/*` — Cổng khách hàng / Ngân hàng (`CLIENT_BANK`): tạo yêu cầu, upload chứng từ vào khe Checklist, theo dõi tiến độ và tải Chứng thư đã ký.
- `/app/admin/compliance` — Quản trị Thẻ TĐV (`vnsg_appraiser_licenses`), Danh sách xung đột (`vnsg_conflict_entities`), Báo cáo TT 38/2024 và Bảng điều khiển `VNSG-Shield Core`.

## 3. Bề mặt C: Mobile Field Survey PWA Offline-First (`(field)`)
- `/survey/[caseId]` — Tối ưu thao tác một tay ngoài trời, độ tương phản cao dưới nắng:
  1. Thẻ trạng thái Offline/Online & Hàng đợi đồng bộ IndexedDB.
  2. Check-in GPS thực tế (hiển thị độ chính xác mét + khoảng cách so với tọa độ đăng ký).
  3. Khung chụp ảnh góc bắt buộc đóng thẳng Watermark tọa độ + UTC timestamp lên Canvas.
  4. Khung chữ ký cảm ứng người dẫn khảo sát (`Signature Pad`) + Nút lưu cục bộ & đồng bộ tự động.
