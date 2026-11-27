#!/usr/bin/env node
/**
 * ============================================================================
 * VALUOS-VN PRODUCTION CRYPTOGRAPHIC KEY GENERATOR (LOCAL ONLY — ZERO COMMIT)
 * Chạy cục bộ: `node scripts/security/generate-prod-keys.mjs`
 * Không ghi bất kỳ khóa nào ra đĩa; chỉ in ra stdout để dán trực tiếp vào Secret Vault.
 * ============================================================================
 */
import crypto from 'node:crypto';

function generateEd25519Base64PemPair() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    privatePem,
    publicPem,
    privateSingleLine: privatePem.trim().replace(/\r?\n/g, '\\n'),
    publicSingleLine: publicPem.trim().replace(/\r?\n/g, '\\n'),
  };
}

const masterKekV1 = crypto.randomBytes(32).toString('hex');
const jwtSecret = crypto.randomBytes(48).toString('base64url');
const jwtRefreshSecret = crypto.randomBytes(48).toString('base64url');
const internalHmacSecret = crypto.randomBytes(32).toString('hex');
const webhookSigningSecret = crypto.randomBytes(32).toString('hex');

const jwtKeyPair = generateEd25519Base64PemPair();
const qrKeyPair = generateEd25519Base64PemPair();

console.log('==============================================================================');
console.log('  VALUOS-VN PRODUCTION SECRETS GENERATOR — VNSG-SHIELD CORE');
console.log('==============================================================================');
console.log('[CANH BAO BAO MAT TUYET DOI]');
console.log('  1. TUYET DOI KHONG luu dau ra nay vao thu muc git, file .env duoc commit hay chat.');
console.log('  2. Dan truc tiep tung khoa vao Secret Vault cua dung nen tang theo bang ben duoi.');
console.log('  3. Xoa lich su terminal (Clear-Host) ngay sau khi nap xong len Render/GitHub.');
console.log('==============================================================================\n');

console.log('--- [1] RENDER GROUP: valuos-shared-secrets (Dung chung cho API + AI Worker) ---');
console.log(`INTERNAL_SERVICE_HMAC_SECRET=${internalHmacSecret}\n`);

console.log('--- [2] RENDER GROUP: valuos-api-secrets (CHI dat tren valuos-api Web Service) ---');
console.log(`VNSG_MASTER_KEK_V1=${masterKekV1}`);
console.log(`VNSG_ACTIVE_KEY_VERSION=1`);
console.log(`VNSG_JWT_SECRET=${jwtSecret}`);
console.log(`VNSG_JWT_REFRESH_SECRET=${jwtRefreshSecret}`);
console.log(`WEBHOOK_SIGNING_SECRET=${webhookSigningSecret}`);
console.log(`JWT_PRIVATE_KEY="${jwtKeyPair.privateSingleLine}"`);
console.log(`JWT_PUBLIC_KEY="${jwtKeyPair.publicSingleLine}"`);
console.log(`QR_SIGNING_PRIVATE_KEY="${qrKeyPair.privateSingleLine}"`);
console.log(`QR_SIGNING_PUBLIC_KEY="${qrKeyPair.publicSingleLine}"\n`);

console.log('--- [3] VERCEL (apps/web) — TUYET DOI KHONG DAN BAT KY KHOA NAO O TREN VAO VERCEL ---');
console.log('  Vercel CHI nhan 3 bien cong khai:');
console.log('    NEXT_PUBLIC_SITE_URL=https://valuos.vn');
console.log('    NEXT_PUBLIC_API_URL=https://api.valuos.vn/api/v1');
console.log('    NEXT_PUBLIC_MAPLIBRE_STYLE_URL=https://demotiles.maplibre.org/style.json\n');

console.log('--- [4] KEY FINGERPRINTS (Dung de ghi nhan lich su xoay vong trong vnsg_key_versions) ---');
console.log(
  `VNSG_MASTER_KEK_V1_SHA256=${crypto.createHash('sha256').update(Buffer.from(masterKekV1, 'hex')).digest('hex')}`,
);
console.log(
  `QR_PUBLIC_KEY_SHA256=${crypto.createHash('sha256').update(qrKeyPair.publicPem, 'utf8').digest('hex')}`,
);
