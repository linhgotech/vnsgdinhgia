import crypto from 'node:crypto';
import { canonicalJsonStringify } from './audit-hash-chain.service';

export interface QrCertificatePayload {
  certificateNumber: string;
  verificationCode: string;
  tenantId: string;
  caseId: string;
  valuationDateIso: string;
  issuedAtIso: string;
  validUntilIso: string;
  pdfSha256: string;
}

export interface Ed25519KeyPairPem {
  privateKeyPem: string;
  publicKeyPem: string;
}

export function generateEd25519KeyPair(): Ed25519KeyPairPem {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return {
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
}

function normalizePemString(pem: string): string {
  return pem.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
}

export class QrSignatureService {
  private readonly privateKey: crypto.KeyObject;
  private readonly publicKey: crypto.KeyObject;

  constructor(keys?: Ed25519KeyPairPem) {
    const resolved =
      keys && keys.privateKeyPem && keys.publicKeyPem
        ? {
            privateKeyPem: normalizePemString(keys.privateKeyPem),
            publicKeyPem: normalizePemString(keys.publicKeyPem),
          }
        : generateEd25519KeyPair();
    this.privateKey = crypto.createPrivateKey(resolved.privateKeyPem);
    this.publicKey = crypto.createPublicKey(resolved.publicKeyPem);
  }

  public signCertificatePayload(payload: QrCertificatePayload): string {
    const message = Buffer.from(canonicalJsonStringify(payload), 'utf8');
    const signature = crypto.sign(null, message, this.privateKey);
    return signature.toString('base64url');
  }

  public verifyCertificatePayload(
    payload: QrCertificatePayload,
    signatureBase64Url: string,
  ): boolean {
    if (!signatureBase64Url || signatureBase64Url.length < 32) {
      return false;
    }
    try {
      const message = Buffer.from(canonicalJsonStringify(payload), 'utf8');
      const sigBuffer = Buffer.from(signatureBase64Url, 'base64url');
      return crypto.verify(null, message, this.publicKey, sigBuffer);
    } catch {
      return false;
    }
  }

  public buildPublicVerifyUrl(
    siteOrigin: string,
    verificationCode: string,
    signatureBase64Url: string,
  ): string {
    const cleanOrigin = siteOrigin.replace(/\/+$/, '');
    return `${cleanOrigin}/verify/${encodeURIComponent(verificationCode)}?sig=${encodeURIComponent(signatureBase64Url)}`;
  }

  public getPublicKeyPem(): string {
    return this.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  }
}
