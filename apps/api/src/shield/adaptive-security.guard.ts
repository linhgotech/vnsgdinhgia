import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from './shield.service';

@Injectable()
export class AdaptiveSecurityGuard implements CanActivate {
  private readonly requestBuckets = new Map<string, number[]>();

  constructor(private readonly shield: VnsgShieldService) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent = String(req.headers['user-agent'] ?? '');
    const now = Date.now();

    const timestamps = (this.requestBuckets.get(ip) ?? []).filter((ts) => now - ts <= 60_000);
    timestamps.push(now);
    this.requestBuckets.set(ip, timestamps);

    const payloadText =
      req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : String(req.body ?? '');

    const verdict = this.shield.ruleEngine.evaluateRequest({
      ip,
      userAgent,
      path: req.originalUrl ?? req.url,
      method: req.method,
      payloadText,
      recentRequestsPerMinute: timestamps.length,
    });

    if (!verdict.allowed) {
      await this.shield
        .recordSecurityEvent({
          eventType: verdict.blockCode ?? 'SHIELD_BLOCKED',
          severity: verdict.action === 'BLOCK' ? 'CRITICAL' : 'HIGH',
          ruleCode: verdict.matchedRuleCodes[0] ?? null,
          riskScore: verdict.riskScore,
          sourceIp: ip,
          userAgent,
          details: {
            path: req.originalUrl ?? req.url,
            reasons: verdict.reasons,
          },
        })
        .catch(() => undefined);

      const status =
        verdict.action === 'THROTTLE' ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.FORBIDDEN;
      throw new VnsgDomainException(
        status,
        verdict.blockCode ?? 'VNSG_SHIELD_BLOCKED',
        verdict.reasons.join('; ') || 'Yêu cầu bị chặn bởi hệ thống bảo vệ VNSG-Shield Core.',
      );
    }

    return true;
  }
}
