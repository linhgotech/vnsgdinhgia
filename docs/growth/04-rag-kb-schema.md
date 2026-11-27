# VALUOS-VN — KIẾN TRÚC KNOWLEDGE BASE & HYBRID RAG (`vnsg_knowledge_chunks`)

**Cơ sở dữ liệu:** Supabase PostgreSQL 16 + `pgvector` (`vector(1536)` + HNSW Index) + PostgreSQL Full-Text Search (`tsvector`).

---

## 1. Phân loại 5 Namespace Tri thức & Kiểm soát Phạm vi Truy cập

| Namespace | Nguồn tài liệu | `access_scope` | Đối tượng truy vấn |
| :--- | :--- | :---: | :--- |
| `LEGAL_CORPUS` | Luật Giá 16/2023/QH15, NĐ 78/2024/NĐ-CP, TT 30/31/32/36/37/38/42/2024/TT-BTC | `PUBLIC` | AI Sales Chat & Tier 1 AI Compliance Auditor |
| `PRODUCT_SPECS` | Đặc tả Workflow 7 giai đoạn, 5 nhóm tài sản, PWA, Open API Ngân hàng | `PUBLIC` | AI Sales Chat & In-App Help |
| `PRICING_PLANS` | Gói Starter/Growth/Enterprise, Free Trial 10 Credit, SLA | `PUBLIC` | AI Sales Chat |
| `SECURITY_SHIELD` | Kiến trúc `VNSG-Shield Core`, AES-256-GCM, RLS, WORM 10 năm | `PUBLIC` | AI Sales Chat & Security FAQ |
| `TENANT_PRIVATE_KB` | Sổ tay nội bộ, quy trình riêng của từng Công ty TĐG | `TENANT_ONLY` | Chỉ nội bộ Tenant đó (cưỡng chế RLS theo `tenant_id`) |

---

## 2. Chiến lược Legal-Aware Chunking & Metadata Filtering

- **Kích thước Chunk:** 500–800 tokens (overlap 100 tokens) cắt theo ranh giới **Chương ➔ Điều ➔ Khoản** cho văn bản pháp luật; giữ nguyên Contextual Header ở đầu mỗi chunk (VD: `[Thông tư 31/2024/TT-BTC | Điều 6 - Kiểm chứng thông tin]`).
- **Lược đồ `metadata` JSONB bắt buộc trong `vnsg_knowledge_chunks`:**
  - `doc_id` (string), `legal_code` (string | null), `article_ref` (string | null), `effective_date` (ISO date), `status` (`active` | `repealed`), `asset_classes` (`VnsgAssetClass[]`), `audience` (`string[]`), `source_url` (string), `content_sha256` (string), `version` (number).
- **Chiến lược Hybrid Retrieval (RRF Fusion):**
  1. Pre-filter cứng: `status = 'active'` AND (`access_scope = 'PUBLIC'` cho khách công khai; hoặc `tenant_id = $tenantId` cho Copilot nội bộ).
  2. Dense Search (`embedding <=> query_vector` trên HNSW `m=16, ef_construction=64`, top 20) + Sparse Lexical Search (`to_tsvector('simple', content)` khớp chính xác số hiệu văn bản như `31/2024/TT-BTC`, top 20).
  3. Reciprocal Rank Fusion ($k = 60$) chọn Top-5 chunk đạt ngưỡng tương đồng `>= 0.72`; không trả lời suy diễn nếu dưới ngưỡng.
