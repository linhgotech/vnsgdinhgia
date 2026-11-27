import crypto from 'node:crypto';
import { HttpException, HttpStatus } from '@nestjs/common';
import type { VnsgApiEnvelope, VnsgApiErrorDetail } from '@valuos/shared-types';

export function buildSuccessEnvelope<T>(
  data: T,
  pagination?: VnsgApiEnvelope<T>['meta']['pagination'],
  requestId?: string,
): VnsgApiEnvelope<T> {
  return {
    success: true,
    data,
    error: null,
    meta: {
      requestId: requestId ?? crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...(pagination ? { pagination } : {}),
    },
  };
}

export function buildErrorEnvelope(
  error: VnsgApiErrorDetail,
  requestId?: string,
): VnsgApiEnvelope<null> {
  return {
    success: false,
    data: null,
    error,
    meta: {
      requestId: requestId ?? crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
  };
}

export class VnsgDomainException extends HttpException {
  constructor(
    status: HttpStatus,
    code: string,
    message: string,
    legalRef?: string,
    details?: Record<string, unknown>,
  ) {
    super(
      buildErrorEnvelope({
        code,
        message,
        ...(legalRef ? { legalRef } : {}),
        ...(details ? { details } : {}),
      }),
      status,
    );
  }
}
