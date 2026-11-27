# VALUOS-VN — E-E-A-T CONTENT BLUEPRINT & LEGAL AUTO-UPDATE PIPELINE

## 1. Chuẩn Google E-E-A-T cho Nội dung Pháp lý Tài chính (YMYL)
1. **Dấu ấn Tác giả Hành nghề (Expertise):** Mọi trang trong Silo 2 & 3 bắt buộc khai báo `author` và `reviewedBy` là Thẩm định viên về giá có Số thẻ Bộ Tài chính, liên kết về `/chuyen-gia/[slug]`.
2. **Trích nguồn Quy phạm Chuẩn xác (Authoritativeness):** Khối *Legal Citation Box* đầu bài liệt kê Số hiệu văn bản (VD: `42/2024/TT-BTC`), ngày hiệu lực (`01/07/2024`) và trạng thái hiệu lực.
3. **Minh bạch Cập nhật (Trustworthiness):** Mọi thay đổi được lưu trong bảng `vnsg_seo_pages.revision_log` và hiển thị rõ `dateModified` trong JSON-LD `Article`.

## 2. Pipeline Tự động Cập nhật khi Bộ Tài chính Ban hành Văn bản Mới
1. **Phát hiện thay đổi:** Cron job kiểm tra danh mục văn bản lĩnh vực Thẩm định giá của Bộ Tài chính.
2. **Đối chiếu tác động:** Tìm các bản ghi `vnsg_seo_pages` và `vnsg_knowledge_chunks` có `legal_code` liên quan.
3. **Sinh bản nháp & Duyệt E-E-A-T:** Tạo bản nháp cập nhật ở trạng thái `DRAFT_REVIEW`, thông báo Thẩm định viên duyệt nội dung.
4. **Xuất bản Đồng bộ Kép:** Khi duyệt ➔ cập nhật `vnsg_seo_pages` (`PUBLISHED`), vô hiệu hóa chunk cũ & nạp chunk mới vào `vnsg_knowledge_chunks` (đồng bộ AI Sales & AI Compliance Auditor), kích hoạt On-Demand ISR Revalidation trên Vercel và cập nhật `sitemap.xml`.
