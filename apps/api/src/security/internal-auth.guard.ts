import crypto from 'node:crypto';
import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { getVnsgEnv } from '../config/env';
import { VnsgDomainException } from '../common/envelope';

export const VNSG_INTERNAL_SIG_HEADER = 'x-vnsg-internal-signature';
export const VNSG_INTERNAL_TS_HEADER = 'x-vnsg-timestamp';
export const VNSG_MAX_REPLAY_WINDOW_SECONDS = 30;

export interface InternalSignedHeaders {
  'X-VNSG-Timestamp': string;
  'X-VNSG-Internal-Signature': string;
}

export function computeInternalHmacSignature(params: {
  secret: string;
  timestampSec: string;
  method: string;
  path: string;
  rawBody: string | Buffer;
}): string {
  const bodyHash = crypto.createHash('sha256').update(params.rawBody).digest('hex');
  const canonical = `${params.timestampSec}.${params.method.toUpperCase()}.${params.path}.${bodyHash}`;
  return crypto.createHmac('sha256', params.secret).update(canonical, 'utf8').digest('hex');
}

export function signInternalServiceRequest(params: {
  method: string;
  path: string;
  rawBody?: string | Buffer;
  secret?: string;
  nowMs?: number;
}): InternalSignedHeaders {
  const env = getVnsgEnv();
  const secret = params.secret ?? env.INTERNAL_SERVICE_HMAC_SECRET;
  const timestampSec = String(Math.floor((params.nowMs ?? Date.now()) / 1000));
  const signature = computeInternalHmacSignature({
    secret,
    timestampSec,
    method: params.method,
    path: params.path,
    rawBody: params.rawBody ?? '',
  });
  return {
    'X-VNSG-Timestamp': timestampSec,
    'X-VNSG-Internal-Signature': signature,
  };
}

export function verifyInternalHmacHeaders(params: {
  secret: string;
  timestampHeader?: string;
  signatureHeader?: string;
  method: string;
  path: string;
  rawBody: string | Buffer;
  nowMs?: number;
}): { valid: boolean; code: string | null } {
  const { secret, timestampHeader, signatureHeader, method, path, rawBody } = params;
  if (!timestampHeader || !signatureHeader) {
    return { valid: false, code: 'INTERNAL_HMAC_HEADERS_MISSING' };
  }
  if (!/^\d{10,12}$/.test(timestampHeader) || !/^[0-9a-f]{64}$/i.test(signatureHeader)) {
    return { valid: false, code: 'INTERNAL_HMAC_FORMAT_INVALID' };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const reqSec = Number(timestampHeader);
  if (Math.abs(nowSec - reqSec) > VNSG_MAX_REPLAY_WINDOW_SECONDS) {
    return { valid: false, code: 'INTERNAL_HMAC_REPLAY_WINDOW_EXCEEDED' };
  }

  const expected = computeInternalHmacSignature({
    secret,
    timestampSec: timestampHeader,
    method,
    path,
    rawBody,
  });

  const expectedBuf = Buffer.from(expected, 'hex');
  const providedBuf = Buffer.from(signatureHeader.toLowerCase(), 'hex');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, code: 'INTERNAL_HMAC_SIGNATURE_MISMATCH' };
  }

  return { valid: true, code: null };
}

@Injectable()
export class InternalHmacAuthGuard implements CanActivate {
  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
    const env = getVnsgEnv();
    const timestampHeader = String(req.headers[VNSG_INTERNAL_TS_HEADER] ?? '');
    const signatureHeader = String(req.headers[VNSG_INTERNAL_SIG_HEADER] ?? '');
    const rawBody =
      req.rawBody ??
      (req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : String(req.body ?? ''));

    const pathOnly = (req.originalUrl ?? req.url).split('?')[0];
    const check = verifyInternalHmacHeaders({
      secret: env.INTERNAL_SERVICE_HMAC_SECRET,
      timestampHeader,
      signatureHeader,
      method: req.method,
      path: pathOnly,
      rawBody,
    });

    if (!check.valid) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        check.code ?? 'INTERNAL_HMAC_INVALID',
        'Xác thực HMAC-SHA256 giao tiếp nội bộ giữa NestJS và FastAPI thất bại hoặc vượt cửa sổ chống Replay 30 giây.',
      );
    }

    return true;
  }
}
