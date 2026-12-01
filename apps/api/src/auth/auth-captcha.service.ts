import crypto from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { getVnsgEnv } from '../config/env';
import { VnsgDomainException } from '../common/envelope';

export type AuthGuardScope = 'LOGIN' | 'REGISTER' | 'FORGOT_OTP';

export interface CaptchaChallengeDto {
  captchaToken: string;
  svgDataUri: string;
  expiresInSeconds: number;
  /** Chỉ trả về trong môi trường unit test để kiểm chứng tự động */
  testCode?: string;
}

export interface AuthAttemptStatus {
  failedAttempts: number;
  lockSeconds: number;
  captchaRequired: boolean;
}

interface FailureRecord {
  failures: number;
  lockedUntilMs: number;
  captchaRequired: boolean;
  updatedAtMs: number;
}

const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_FAILURES_BEFORE_LOCK = 3;
const TEMP_LOCK_MS = 5_000;
const RECORD_TTL_MS = 15 * 60_000;
const CAPTCHA_TTL_MS = 5 * 60_000;

@Injectable()
export class AuthCaptchaService {
  private readonly failureMap = new Map<string, FailureRecord>();
  private readonly consumedNonces = new Map<string, number>();

  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private signPayload(payloadB64: string): string {
    const env = getVnsgEnv();
    return crypto
      .createHmac('sha256', env.VNSG_JWT_SECRET)
      .update(`vnsg-captcha-v1:${payloadB64}`, 'utf8')
      .digest('base64url');
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, exp] of this.consumedNonces.entries()) {
      if (exp <= now) this.consumedNonces.delete(k);
    }
    for (const [k, rec] of this.failureMap.entries()) {
      if (now - rec.updatedAtMs > RECORD_TTL_MS) this.failureMap.delete(k);
    }
  }

  private buildKey(scope: AuthGuardScope, subject: string): string {
    return `${scope}:${subject.trim().toLowerCase() || 'anonymous'}`;
  }

  private buildSvgDataUri(code: string): string {
    const chars = code.split('');
    const palette = ['#1d4ed8', '#8c672b', '#0f172a', '#1e40af', '#7a5010'];

    const charEls = chars
      .map((ch, idx) => {
        const x = 22 + idx * 30 + (crypto.randomInt(0, 7) - 3);
        const y = 34 + (crypto.randomInt(0, 9) - 4);
        const rot = crypto.randomInt(-18, 19);
        const fill = palette[(idx + crypto.randomInt(0, palette.length)) % palette.length];
        return `<text x="${x}" y="${y}" fill="${fill}" font-family="ui-monospace,Consolas,monospace" font-size="25" font-weight="900" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
      })
      .join('');

    const noiseLines = Array.from({ length: 4 }, () => {
      const x1 = crypto.randomInt(4, 30);
      const y1 = crypto.randomInt(6, 46);
      const x2 = crypto.randomInt(140, 174);
      const y2 = crypto.randomInt(6, 46);
      const cx = crypto.randomInt(55, 120);
      const cy = crypto.randomInt(4, 48);
      return `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" stroke="rgba(47,111,237,0.28)" stroke-width="1.4" fill="none" />`;
    }).join('');

    const dots = Array.from({ length: 18 }, () => {
      const cx = crypto.randomInt(6, 170);
      const cy = crypto.randomInt(6, 46);
      const r = (crypto.randomInt(8, 16) / 10).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(184,130,31,0.34)" />`;
    }).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="52" viewBox="0 0 176 52">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="55%" stop-color="#eff6ff"/>
          <stop offset="100%" stop-color="#fef9ec"/>
        </linearGradient>
      </defs>
      <rect width="176" height="52" rx="12" fill="url(#bg)" stroke="#cbd5e1" stroke-width="1"/>
      ${dots}
      ${noiseLines}
      ${charEls}
    </svg>`;

    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  }

  public generateChallenge(): CaptchaChallengeDto {
    this.pruneExpired();
    const bytes = crypto.randomBytes(5);
    let code = '';
    for (const b of bytes) {
      code += CAPTCHA_ALPHABET[b % CAPTCHA_ALPHABET.length];
    }

    const nonce = crypto.randomBytes(12).toString('hex');
    const exp = Date.now() + CAPTCHA_TTL_MS;
    const payloadB64 = Buffer.from(
      JSON.stringify({
        nonce,
        answerHash: this.sha256(code),
        exp,
      }),
      'utf8',
    ).toString('base64url');
    const sig = this.signPayload(payloadB64);

    return {
      captchaToken: `${payloadB64}.${sig}`,
      svgDataUri: this.buildSvgDataUri(code),
      expiresInSeconds: Math.round(CAPTCHA_TTL_MS / 1000),
      ...(process.env.NODE_ENV === 'test' ? { testCode: code } : {}),
    };
  }

  public verifyChallenge(captchaToken?: string, captchaAnswer?: string): boolean {
    this.pruneExpired();
    if (!captchaToken || !captchaAnswer) return false;
    const parts = captchaToken.split('.');
    if (parts.length !== 2) return false;

    const [payloadB64, presentedSig] = parts;
    const expectedSig = this.signPayload(payloadB64);
    const sigA = Buffer.from(presentedSig, 'utf8');
    const sigB = Buffer.from(expectedSig, 'utf8');
    if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      return false;
    }

    let decoded: { nonce?: string; answerHash?: string; exp?: number };
    try {
      decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        nonce?: string;
        answerHash?: string;
        exp?: number;
      };
    } catch {
      return false;
    }

    if (!decoded.nonce || !decoded.answerHash || !decoded.exp || decoded.exp < Date.now()) {
      return false;
    }
    if (this.consumedNonces.has(decoded.nonce)) {
      return false;
    }

    const presentedHash = this.sha256(captchaAnswer.trim().toUpperCase());
    const bufA = Buffer.from(presentedHash, 'utf8');
    const bufB = Buffer.from(decoded.answerHash, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return false;
    }

    // Mã CAPTCHA chỉ dùng 1 lần duy nhất
    this.consumedNonces.set(decoded.nonce, decoded.exp);
    return true;
  }

  public assertAllowed(
    scope: AuthGuardScope,
    subject: string,
    captchaToken?: string,
    captchaAnswer?: string,
  ): void {
    this.pruneExpired();
    const key = this.buildKey(scope, subject);
    const rec = this.failureMap.get(key);
    if (!rec) return;

    const now = Date.now();
    if (now < rec.lockedUntilMs) {
      const remainingSec = Math.max(1, Math.ceil((rec.lockedUntilMs - now) / 1000));
      throw new VnsgDomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'AUTH_TEMP_LOCKED',
        `Bạn đã nhập sai quá 3 lần. Hệ thống tự động khóa ${remainingSec} giây và yêu cầu xác thực Mã CAPTCHA.`,
        undefined,
        {
          failedAttempts: rec.failures,
          lockSeconds: remainingSec,
          captchaRequired: true,
        },
      );
    }

    if (rec.captchaRequired) {
      if (!captchaToken || !captchaAnswer?.trim()) {
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'CAPTCHA_REQUIRED',
          'Vui lòng nhập đúng Mã CAPTCHA hiển thị để tiếp tục xác thực hệ thống.',
          undefined,
          {
            failedAttempts: rec.failures,
            lockSeconds: 0,
            captchaRequired: true,
          },
        );
      }
      const ok = this.verifyChallenge(captchaToken, captchaAnswer);
      if (!ok) {
        const nextStatus = this.recordFailure(scope, subject);
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'CAPTCHA_INVALID',
          'Mã CAPTCHA không chính xác hoặc đã hết hạn. Hệ thống tạm khóa 5 giây, vui lòng nhập mã mới.',
          undefined,
          {
            failedAttempts: nextStatus.failedAttempts,
            lockSeconds: nextStatus.lockSeconds,
            captchaRequired: true,
          },
        );
      }
    }
  }

  public recordFailure(scope: AuthGuardScope, subject: string): AuthAttemptStatus {
    const key = this.buildKey(scope, subject);
    const now = Date.now();
    const prev = this.failureMap.get(key);
    const failures = (prev?.failures ?? 0) + 1;
    const locked = failures >= MAX_FAILURES_BEFORE_LOCK;
    const next: FailureRecord = {
      failures,
      lockedUntilMs: locked ? now + TEMP_LOCK_MS : 0,
      captchaRequired: locked || Boolean(prev?.captchaRequired),
      updatedAtMs: now,
    };
    this.failureMap.set(key, next);
    return {
      failedAttempts: next.failures,
      lockSeconds: locked ? Math.round(TEMP_LOCK_MS / 1000) : 0,
      captchaRequired: next.captchaRequired,
    };
  }

  public resetFailures(scope: AuthGuardScope, subject: string): void {
    this.failureMap.delete(this.buildKey(scope, subject));
  }
}
