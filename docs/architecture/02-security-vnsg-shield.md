# VALUOS-VN — KIẾN TRÚC BẢO MẬT `VNSG-SHIELD CORE` (`packages/vnsg-shield`)

**Mục tiêu:** Bảo vệ toàn diện PII khách hàng, kho giá thị trường CompDB, tính toàn vẹn chuỗi chứng cứ pháp lý 10 năm và khả năng phản ứng nóng trước mối đe dọa mới mà không cần khởi động lại máy chủ.

---

## 1. Envelope Encryption (`AES-256-GCM` + `HKDF-SHA256` Key Rotation) & Password Hashing (`Argon2id`)

```
Master KEK (VNSG_MASTER_KEK_HEX) + key_version (vnsg_key_versions) + tenant_id
         │
         ▼ HKDF-SHA256(ikm=KEK, salt=tenant_id, info="vnsg-kek-v{N}")
   Tenant Wrapping Key (TWK, 32 bytes)
         │
         ▼ AES-256-GCM Wrap
   Random DEK (32 bytes / bản ghi) ──► Mã hóa Plaintext bằng AES-256-GCM (IV 12 bytes + AuthTag 16 bytes + AAD=tenant_id:entity)
```

- **Định dạng lưu trữ (Ciphertext Envelope):** `v{keyVersion}:{wrappedDekB64}:{wrapIvB64}:{wrapTagB64}:{dataIvB64}:{dataTagB64}:{ciphertextB64}`.
- **Xoay vòng khóa (Key Rotation):** Tạo bản ghi mới trong `vnsg_key_versions`, giải mã DEK bằng phiên bản cũ và bọc lại DEK bằng phiên bản mới mà không cần giải mã lại toàn bộ file lớn.
- **Mật khẩu người dùng:** Băm bằng `Argon2id` (memoryCost 64 MiB, timeCost 3, parallelism 1) hoặc fallback `scrypt` chuẩn NIST khi chạy trên môi trường không hỗ trợ native binding, so sánh bằng `crypto.timingSafeEqual`.

---

## 2. Chuỗi Băm Bất biến 10 năm (`vnsg_audit_hash_chain` — Cryptographic Audit Chain)

- Mỗi hành động trọng yếu (Conflict Check, Miễn trừ Giám đốc, Chốt Bảng tính, Duyệt QA, Ký phát hành Chứng thư, Thu hồi Chứng thư) tạo 1 bản ghi nối tiếp theo `sequence_no`:
  - `canonical_payload`: Chuỗi JSON đã sắp xếp khóa theo thứ tự từ điển (deterministic canonical serialization).
  - `record_hash = SHA256(prev_hash + "|" + tenant_id + "|" + sequence_no + "|" + action + "|" + canonical_payload + "|" + created_at_iso)`.
- **Bảo vệ 2 lớp:**
  1. **Database Trigger (`vnsg_prevent_audit_mutation`):** Ném lỗi PostgreSQL ngay lập tức với bất kỳ câu lệnh `UPDATE` hoặc `DELETE` nào trên `vnsg_audit_hash_chain`.
  2. **Kiểm toán độc lập (`verifyChainIntegrity()`):** Quét lại toàn bộ chuỗi băm; chỉ cần 1 ký tự lịch sử bị chỉnh sửa ở tầng đĩa, chuỗi băm sẽ lệch tức thì và trả về chính xác `brokenSequenceNo`.

---

## 3. Xác thực Chứng thư QR Chống Giả mạo (`Ed25519`)

- Payload ký số: `{ certNumber, tenantId, caseId, issuedAt, validUntil, pdfSha256 }`.
- Ký bằng khóa riêng **Ed25519** (`crypto.sign(null, Buffer.from(canonical), privateKey)`), mã hóa `base64url` gắn trực tiếp vào đường dẫn `/verify/{certificateCode}?sig={signature}`.
- Cổng công khai xác minh chữ ký Ed25519 + đối chiếu trạng thái thực tế (`ISSUED` / `EXPIRED` / `REVOKED`) và hạn tối đa 06 tháng theo Luật Giá 16/2023.

---

## 4. Adaptive Security Rule Engine (Hot-Reload qua Redis Pub/Sub)

- Các quy tắc bảo mật lưu có phiên bản trong bảng `vnsg_security_rules`:
  - `PROMPT_INJECTION`: Chặn các mẫu ép AI bỏ qua chỉ dẫn hệ thống (`ignore previous instructions`, `reveal system prompt`, `dump tenant`, `UNION SELECT`, `<script>`, v.v.).
  - `ANTI_SCRAPING`: Chấm điểm rủi ro theo tốc độ tải TSSS/trang tài liệu, phát hiện User-Agent bot tự động, chặn vượt ngưỡng theo IP/User/Tenant.
  - `PAYLOAD_WAF`: Chặn mẫu SQL Injection, XSS, Path Traversal (`../`) trước khi đi vào Controller.
- Khi CI/CD workflow `.github/workflows/vnsg-shield-rule-sync.yml` hoặc Admin cập nhật luật mới vào `vnsg_security_rules`, hệ thống phát thông điệp lên kênh Redis Pub/Sub `vnsg:shield:rules:updated` ➔ mọi instance `apps/api` tự nạp lại bộ luật vào RAM trong **< 2 giây** mà không downtime.
