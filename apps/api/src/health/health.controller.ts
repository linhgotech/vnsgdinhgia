import { Controller, Get } from '@nestjs/common';
import { buildSuccessEnvelope } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

@Controller('health')
export class HealthController {
  constructor(private readonly shield: VnsgShieldService) {}

  @Get()
  public check() {
    return buildSuccessEnvelope({
      service: 'valuos-vn-api',
      status: 'ok',
      activeShieldRules: this.shield.ruleEngine.getActiveRules().length,
      activeKeyVersion: this.shield.crypto.getActiveKeyVersion(),
      lastRuleReloadIso: this.shield.ruleEngine.getLastReloadIso(),
    });
  }
}
