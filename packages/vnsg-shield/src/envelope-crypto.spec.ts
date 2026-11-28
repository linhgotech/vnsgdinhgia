import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { EnvelopeCryptoService } from './envelope-crypto.service';

test('EnvelopeCryptoService encrypts, decrypts, rotates keys, and rejects truncated GCM auth tags', () => {
  const kekV1 = crypto.randomBytes(32).toString('hex');
  const kekV2 = crypto.randomBytes(32).toString('hex');
  const service = new EnvelopeCryptoService({
    masterKekHex: kekV1,
    activeKeyVersion: 1,
  });

  const tenantId = 'tenant-vnsg-test-001';
  const aadContext = 'case:tax_code';
  const plaintext = '0109988776-VN';

  const envelope = service.encryptField(plaintext, tenantId, aadContext);
  assert.equal(service.decryptField(envelope, tenantId, aadContext), plaintext);

  // Key rotation to v2 must preserve plaintext integrity
  service.registerMasterKey(2, kekV2);
  service.setActiveKeyVersion(2);
  const rotated = service.rotateFieldEnvelope(envelope, tenantId, 2);
  assert.ok(rotated.startsWith('v2:'));
  assert.equal(service.decryptField(rotated, tenantId, aadContext), plaintext);

  // Truncated 4-byte auth tag must be rejected strictly (128-bit GCM authTagLength enforcement)
  const segments = rotated.split(':');
  segments[5] = Buffer.from(segments[5], 'base64').subarray(0, 4).toString('base64');
  assert.throws(
    () => service.decryptField(segments.join(':'), tenantId, aadContext),
    /VNSG_SHIELD_INVALID_AUTH_TAG/,
  );

  // Password hashing and verification roundtrip (runtime-generated test fixture)
  const samplePass = crypto.randomBytes(12).toString('hex');
  const otherPass = crypto.randomBytes(12).toString('hex');
  const hash = service.hashPassword(samplePass);
  assert.equal(service.verifyPassword(samplePass, hash), true);
  assert.equal(service.verifyPassword(otherPass, hash), false);
});
