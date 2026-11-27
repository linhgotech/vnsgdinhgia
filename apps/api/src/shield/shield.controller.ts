import { Controller, Post, UseGuards } from '@nestjs/common';
import { buildSuccessEnvelope } from '../common/envelope';
import { VnsgJwtAuthGuard, VnsgRoles, VnsgRolesGuard } from '../auth/auth.guards';
import { VnsgShieldService } from './shield.service';

@Controller('shield')
export class VnsgShieldController {
  constructor(private readonly shield: VnsgShieldService) {}

  @Post('rules/reload')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('DIRECTOR', 'SUPER_ADMIN')
  public async reloadRules() {
    const result = await this.shield.reloadRulesFromDatabase();
    return buildSuccessEnvelope(result);
  }
}
