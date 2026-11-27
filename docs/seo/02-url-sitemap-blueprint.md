# VALUOS-VN — URL STRUCTURE, DYNAMIC SITEMAP & ROBOTS BLUEPRINT

## 1. Quy tắc Route & Tránh Xung đột Kiến trúc Ứng dụng

| Nhóm Route | Tiền tố Đường dẫn | Quyền Index (SEO) | Mô tả & Đồng bộ |
| :--- | :--- | :---: | :--- |
| **Public Landing & SEO Silos** | `/`, `/phan-mem-tham-dinh-gia`, `/phap-ly-tham-dinh-gia/*`, `/checklist-ho-so/*`, `/cong-cu/*`, `/chuyen-gia/*` | **ALLOW (`index, follow`)** | Render SSR/ISR từ bảng `vnsg_seo_pages` trên Vercel Edge |
| **QR Verification Landing** | `/verify` | **ALLOW (`index, follow`)** | Trang giới thiệu & ô nhập mã kiểm tra chứng thư |
| **QR Individual Certificate** | `/verify/[code]` | **DISALLOW (`noindex, nofollow`)** | Mở cho người quét QR nhưng chặn Google index để bảo mật dữ liệu khách hàng |
| **SaaS Workspace Nội bộ** | `/app/*`, `/dashboard`, `/cases/*`, `/survey/*` | **DISALLOW (`noindex, nofollow`)** | Bắt buộc xác thực JWT + RBAC + RLS |
| **Client/Bank Portal & Auth** | `/portal/*`, `/auth/*`, `/api/*`, `/admin/*` | **DISALLOW (`noindex, nofollow`)** | Chặn tuyệt đối trong `robots.txt` và header `X-Robots-Tag` |

## 2. Dynamic Sitemap Architecture
- `apps/web/src/app/sitemap.ts` truy vấn endpoint `GET /api/v1/public/seo/sitemap` (đọc từ `vnsg_seo_pages WHERE status = 'PUBLISHED' AND is_indexable = true`) để tự sinh danh sách URL chuẩn kèm `lastModified`, `changeFrequency`, `priority`.
- Mọi bài pháp lý ở Silo 2 đều liên kết ngữ cảnh về Checklist tương ứng ở Silo 3 và trang chuyển đổi `/phan-mem-tham-dinh-gia` (mật độ 4–6 contextual links / 1.000 từ).

## 3. Cấu hình `robots.txt` Chuẩn hóa (`apps/web/src/app/robots.ts`)
- `Allow`: `/`, `/phan-mem-tham-dinh-gia`, `/phap-ly-tham-dinh-gia`, `/checklist-ho-so`, `/cong-cu`, `/chuyen-gia`, `/verify$`
- `Disallow`: `/app/`, `/portal/`, `/admin/`, `/auth/`, `/api/`, `/dashboard/`, `/cases/`, `/survey/`, `/verify/`
- `Sitemap`: `https://valuos.vn/sitemap.xml`
