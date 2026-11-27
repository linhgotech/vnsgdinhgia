# VALUOS-VN — TCO & INFRASTRUCTURE CAPACITY PLAN

**Hạ tầng triển khai cố định:** GitHub + Supabase + Render + Vercel + Redis (Render Key Value) + Hybrid OCR/LLM API  
**Đơn vị tiền tệ dự toán:** USD / tháng (Tỷ giá quy chiếu: 1 USD ≈ 25.400 VNĐ)

---

## 1. Giả định Định mức Tải & Dữ liệu (Capacity Assumptions)

- **Số hồ sơ trung bình / 1 Công ty TĐG (Tenant) / tháng:** `120 hồ sơ`
- **Dung lượng tệp / hồ sơ (Hồ sơ pháp lý + 12 ảnh khảo sát + Chứng cứ TSSS + Gói WORM PDF/DOCX):** `25 MB` ➔ `3 GB/tenant/tháng` (bình quân tích lũy năm đầu ≈ `18 GB/tenant`).
- **Tải OCR & AI Audit / hồ sơ:** `15 trang OCR` (Hybrid PaddleOCR + Vision LLM cho Sổ đỏ phức tạp) + `2 lượt AI Audit` ≈ **\$0.045 / hồ sơ**.
- **Tải AI Sales RAG:** ~150 lượt hội thoại/tenant-equivalent/tháng ≈ **\$0.004 / hội thoại**.
- **ARPU SaaS mục tiêu (Trung bình các gói Starter/Growth/Enterprise):** **\$299 / tenant / tháng** (~7,6 triệu VNĐ/tháng).

---

## 2. Bảng Dự toán TCO hàng tháng theo 3 Quy mô SaaS Multi-Tenant

| Hạng mục Hạ tầng & Dịch vụ | Quy mô 10 Tenants (1.200 HS/tháng) | Quy mô 50 Tenants (6.000 HS/tháng) | Quy mô 200 Tenants (24.000 HS/tháng) | Cấu hình Triển khai Thực tế |
| :--- | :---: | :---: | :---: | :--- |
| **GitHub** (Team + Actions CI/CD + SAST/CVE) | \$40 | \$120 | \$350 | GitHub Team + Actions runner cho CodeQL, Trivy, Gitleaks, k6 |
| **Supabase** (PG 16 + PostGIS + pgvector + WORM Storage + PITR) | \$75 | \$290 | \$1.150 | 10T: Pro + Small Compute<br>50T: Pro + Large Compute + PITR<br>200T: Team/Enterprise + 2XL Compute + 3.6 TB WORM Storage |
| **Render** (`valuos-api`, `valuos-ai-worker`, `valuos-redis`) | \$95 | \$340 | \$1.280 | 10T: 1× API Standard + 1× Worker Standard + Redis Starter<br>50T: 2× API Pro + 3× Worker Pro Plus + Redis Standard<br>200T: 4× API Pro Plus + 8× Worker Pro Max + Redis Pro |
| **Vercel** (`apps/web` Edge/SSR/ISR + OG + Analytics) | \$40 | \$120 | \$420 | Pro Team + Edge ISR Bandwidth + On-Demand Revalidation |
| **OCR & LLM API** (Hybrid OCR + AI Auditor + RAG Sales) | \$65 | \$310 | \$1.180 | Gồm 15% buffer dự phòng cao điểm cuối quý/cuối năm |
| **Observability & Messaging** (Sentry, Zalo ZNS, Resend, Cloudflare) | \$35 | \$115 | \$390 | Sentry Team, Zalo ZNS nhắc SLA, Resend Email, DNS/WAF |
| **TỔNG TCO HẠ TẦNG / THÁNG** | **\$350** | **\$1.295** | **\$4.770** | Toàn bộ chi phí vận hành Production |
| **Chi phí / 1 Công ty TĐG / tháng** | **\$35.00** | **\$25.90** | **\$23.85** | Giảm 31.8% đơn giá nhờ tối ưu Compute & Multi-tenant |
| **Chi phí / 1 Hồ sơ Thẩm định giá** | **\$0.29** | **\$0.22** | **\$0.20** | ~5.000 VNĐ/hồ sơ (bao gồm WORM 10 năm + AI) |
| **Doanh thu SaaS dự kiến (ARPU \$299)** | **\$2.990** | **\$14.950** | **\$59.800** | Chưa tính doanh thu phụ từ B2B2C Lead & Bank Integration |
| **Biên lợi nhuận gộp hạ tầng (Gross Margin)** | **88.3%** | **91.3%** | **92.0%** | Đạt chuẩn SaaS B2B bền vững (> 80%) |

---

## 3. Chính sách Kiểm soát Chi phí (FinOps Guardrails)

1. **Tối ưu OCR theo tầng (Tiered Extraction):** Văn bản PDF có lớp text (`pdfplumber`) không gọi Vision LLM; chỉ chuyển ảnh scan/chụp tay qua Vision API ➔ cắt giảm ~45% chi phí token.
2. **Giới hạn Free Trial chặt chẽ:** Mỗi Tenant Trial cấp tối đa **10 Credit** gắn khóa cứng ở bảng `vnsg_tenants.trial_credits_remaining`, chặn tạo nhiều tài khoản trùng MST/SĐT.
3. **Phân tầng lưu trữ WORM 10 năm:** Hồ sơ đã chốt sau 12 tháng tự động nén gói Zip + manifest SHA-256 chuyển sang Storage Class lưu trữ lạnh (Archival Tier) nhưng vẫn bảo toàn khóa bất biến Object Lock đủ 3.653 ngày.
4. **Cảnh báo vượt ngân sách:** Thiết lập Hard Quota Alert ở 70% / 90% ngân sách LLM/OCR và Supabase Egress bắn về kênh vận hành Telegram/Slack của DevOps.
