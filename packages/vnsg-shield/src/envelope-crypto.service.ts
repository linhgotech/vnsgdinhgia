import crypto from 'node:crypto';

export interface EnvelopeCryptoConfig {
  masterKekHex: string;
  activeKeyVersion: number;
  previousMasterKeksByVersion?: Record<number, string>;
}

export interface EncryptedEnvelopeParts {
  keyVersion: number;
  wrappedDekB64: string;
  wrapIvB64: string;
  wrapTagB64: string;
  dataIvB64: string;
  dataTagB64: string;
  ciphertextB64: string;
}

type NodeCryptoWithArgon2 = typeof crypto & {
  argon2Sync?: (
    algorithm: 'argon2id',
    parameters: {
      message: Buffer | string;
      nonce: Buffer;
      parallelism: number;
      tagLength: number;
      memory: number;
      passes: number;
    },
  ) => Buffer;
};

const cryptoExt = crypto as NodeCryptoWithArgon2;

export class EnvelopeCryptoService {
  private readonly masterKeks: Map<number, Buffer>;
  private activeKeyVersion: number;

  constructor(config: EnvelopeCryptoConfig) {
    this.masterKeks = new Map<number, Buffer>();
    this.activeKeyVersion = config.activeKeyVersion;
    this.registerMasterKey(config.activeKeyVersion, config.masterKekHex);
    if (config.previousMasterKeksByVersion) {
      for (const [verStr, hex] of Object.entries(config.previousMasterKeksByVersion)) {
        this.registerMasterKey(Number(verStr), hex);
      }
    }
  }

  public registerMasterKey(version: number, masterKekHex: string): void {
    const buf = Buffer.from(masterKekHex, 'hex');
    if (buf.length !== 32) {
      throw new Error(`VNSG_SHIELD_INVALID_KEK: Key version ${version} phải có đúng 32 bytes (64 ký tự hex).`);
    }
    this.masterKeks.set(version, buf);
  }

  public setActiveKeyVersion(version: number): void {
    if (!this.masterKeks.has(version)) {
      throw new Error(`VNSG_SHIELD_KEY_VERSION_MISSING: Không tìm thấy KEK phiên bản ${version}.`);
    }
    this.activeKeyVersion = version;
  }

  public getActiveKeyVersion(): number {
    return this.activeKeyVersion;
  }

  public getKeyDigest(version: number): string {
    const kek = this.masterKeks.get(version);
    if (!kek) {
      throw new Error(`VNSG_SHIELD_KEY_VERSION_MISSING: Không tìm thấy KEK phiên bản ${version}.`);
    }
    return crypto.createHash('sha256').update(kek).digest('hex');
  }

  private deriveTenantWrappingKey(tenantId: string, keyVersion: number): Buffer {
    const masterKek = this.masterKeks.get(keyVersion);
    if (!masterKek) {
      throw new Error(`VNSG_SHIELD_KEY_VERSION_MISSING: KEK phiên bản ${keyVersion} chưa được đăng ký.`);
    }
    const derived = crypto.hkdfSync(
      'sha256',
      masterKek,
      Buffer.from(tenantId, 'utf8'),
      Buffer.from(`vnsg-tenant-kek-v${keyVersion}`, 'utf8'),
      32,
    );
    return Buffer.from(derived);
  }

  public encryptField(plaintext: string, tenantId: string, aadContext: string): string {
    const keyVersion = this.activeKeyVersion;
    const twk = this.deriveTenantWrappingKey(tenantId, keyVersion);
    const dek = crypto.randomBytes(32);

    const dataIv = crypto.randomBytes(12);
    const dataCipher = crypto.createCipheriv('aes-256-gcm', dek, dataIv, { authTagLength: 16 });
    dataCipher.setAAD(Buffer.from(`${tenantId}:${aadContext}`, 'utf8'));
    const encryptedData = Buffer.concat([
      dataCipher.update(plaintext, 'utf8'),
      dataCipher.final(),
    ]);
    const dataTag = dataCipher.getAuthTag();

    const wrapIv = crypto.randomBytes(12);
    const wrapCipher = crypto.createCipheriv('aes-256-gcm', twk, wrapIv, { authTagLength: 16 });
    wrapCipher.setAAD(Buffer.from(`v${keyVersion}:${tenantId}`, 'utf8'));
    const wrappedDek = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
    const wrapTag = wrapCipher.getAuthTag();

    dek.fill(0);
    twk.fill(0);

    return [
      `v${keyVersion}`,
      wrappedDek.toString('base64'),
      wrapIv.toString('base64'),
      wrapTag.toString('base64'),
      dataIv.toString('base64'),
      dataTag.toString('base64'),
      encryptedData.toString('base64'),
    ].join(':');
  }

  public decryptField(envelope: string, tenantId: string, aadContext: string): string {
    const parts = this.parseEnvelope(envelope);
    const wrapTag = Buffer.from(parts.wrapTagB64, 'base64');
    const dataTag = Buffer.from(parts.dataTagB64, 'base64');
    if (wrapTag.length !== 16 || dataTag.length !== 16) {
      throw new Error('VNSG_SHIELD_INVALID_AUTH_TAG: GCM authentication tag bắt buộc đúng 16 bytes (128-bit).');
    }
    const twk = this.deriveTenantWrappingKey(tenantId, parts.keyVersion);

    const unwrapDecipher = crypto.createDecipheriv(
      'aes-256-gcm',
      twk,
      Buffer.from(parts.wrapIvB64, 'base64'),
      { authTagLength: 16 },
    );
    unwrapDecipher.setAAD(Buffer.from(`v${parts.keyVersion}:${tenantId}`, 'utf8'));
    unwrapDecipher.setAuthTag(wrapTag);
    const dek = Buffer.concat([
      unwrapDecipher.update(Buffer.from(parts.wrappedDekB64, 'base64')),
      unwrapDecipher.final(),
    ]);

    const dataDecipher = crypto.createDecipheriv(
      'aes-256-gcm',
      dek,
      Buffer.from(parts.dataIvB64, 'base64'),
      { authTagLength: 16 },
    );
    dataDecipher.setAAD(Buffer.from(`${tenantId}:${aadContext}`, 'utf8'));
    dataDecipher.setAuthTag(dataTag);
    const plaintext = Buffer.concat([
      dataDecipher.update(Buffer.from(parts.ciphertextB64, 'base64')),
      dataDecipher.final(),
    ]).toString('utf8');

    dek.fill(0);
    twk.fill(0);
    return plaintext;
  }

  public rotateFieldEnvelope(
    envelope: string,
    tenantId: string,
    targetKeyVersion: number = this.activeKeyVersion,
  ): string {
    const parts = this.parseEnvelope(envelope);
    if (parts.keyVersion === targetKeyVersion) {
      return envelope;
    }

    const wrapTag = Buffer.from(parts.wrapTagB64, 'base64');
    if (wrapTag.length !== 16) {
      throw new Error('VNSG_SHIELD_INVALID_AUTH_TAG: GCM wrap authentication tag bắt buộc đúng 16 bytes.');
    }

    const oldTwk = this.deriveTenantWrappingKey(tenantId, parts.keyVersion);
    const unwrapDecipher = crypto.createDecipheriv(
      'aes-256-gcm',
      oldTwk,
      Buffer.from(parts.wrapIvB64, 'base64'),
      { authTagLength: 16 },
    );
    unwrapDecipher.setAAD(Buffer.from(`v${parts.keyVersion}:${tenantId}`, 'utf8'));
    unwrapDecipher.setAuthTag(wrapTag);
    const dek = Buffer.concat([
      unwrapDecipher.update(Buffer.from(parts.wrappedDekB64, 'base64')),
      unwrapDecipher.final(),
    ]);

    const newTwk = this.deriveTenantWrappingKey(tenantId, targetKeyVersion);
    const newWrapIv = crypto.randomBytes(12);
    const wrapCipher = crypto.createCipheriv('aes-256-gcm', newTwk, newWrapIv, { authTagLength: 16 });
    wrapCipher.setAAD(Buffer.from(`v${targetKeyVersion}:${tenantId}`, 'utf8'));
    const newWrappedDek = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
    const newWrapTag = wrapCipher.getAuthTag();

    dek.fill(0);
    oldTwk.fill(0);
    newTwk.fill(0);

    return [
      `v${targetKeyVersion}`,
      newWrappedDek.toString('base64'),
      newWrapIv.toString('base64'),
      newWrapTag.toString('base64'),
      parts.dataIvB64,
      parts.dataTagB64,
      parts.ciphertextB64,
    ].join(':');
  }

  public parseEnvelope(envelope: string): EncryptedEnvelopeParts {
    const segments = envelope.split(':');
    if (segments.length !== 7 || !segments[0].startsWith('v')) {
      throw new Error('VNSG_SHIELD_MALFORMED_ENVELOPE: Định dạng chuỗi mã hóa không hợp lệ.');
    }
    const keyVersion = Number(segments[0].slice(1));
    if (!Number.isInteger(keyVersion) || keyVersion < 1) {
      throw new Error('VNSG_SHIELD_MALFORMED_ENVELOPE: Phiên bản khóa không hợp lệ.');
    }
    return {
      keyVersion,
      wrappedDekB64: segments[1],
      wrapIvB64: segments[2],
      wrapTagB64: segments[3],
      dataIvB64: segments[4],
      dataTagB64: segments[5],
      ciphertextB64: segments[6],
    };
  }

  public hashPassword(password: string): string {
    const salt = crypto.randomBytes(16);
    if (typeof cryptoExt.argon2Sync === 'function') {
      const memory = 65536;
      const passes = 3;
      const parallelism = 1;
      const derived = cryptoExt.argon2Sync('argon2id', {
        message: password,
        nonce: salt,
        memory,
        passes,
        parallelism,
        tagLength: 32,
      });
      return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${salt.toString('base64')}$${derived.toString('base64')}`;
    }
    const derived = crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
    return `$scrypt$N=16384,r=8,p=1$${salt.toString('base64')}$${derived.toString('base64')}`;
  }

  public verifyPassword(password: string, storedHash: string): boolean {
    if (storedHash.startsWith('$argon2id$') && typeof cryptoExt.argon2Sync === 'function') {
      const parts = storedHash.split('$');
      if (parts.length !== 6) return false;
      const params = Object.fromEntries(
        parts[3].split(',').map((kv) => {
          const [k, v] = kv.split('=');
          return [k, Number(v)];
        }),
      );
      const salt = Buffer.from(parts[4], 'base64');
      const expected = Buffer.from(parts[5], 'base64');
      const actual = cryptoExt.argon2Sync('argon2id', {
        message: password,
        nonce: salt,
        memory: params.m || 65536,
        passes: params.t || 3,
        parallelism: params.p || 1,
        tagLength: expected.length,
      });
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    }
    if (storedHash.startsWith('$scrypt$')) {
      const parts = storedHash.split('$');
      if (parts.length !== 5) return false;
      const salt = Buffer.from(parts[3], 'base64');
      const expected = Buffer.from(parts[4], 'base64');
      const actual = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
      return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    }
    return false;
  }

  public deterministicLookupHash(value: string, tenantId: string): string {
    const twk = this.deriveTenantWrappingKey(tenantId, 1);
    const digest = crypto
      .createHmac('sha256', twk)
      .update(value.trim().toUpperCase(), 'utf8')
      .digest('hex');
    twk.fill(0);
    return digest;
  }
}
