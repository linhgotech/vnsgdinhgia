import { Body, Controller, Get, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { CreateAppraiserLicenseSchema, CreateConflictEntitySchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { GovernanceService } from './governance.service';

@Controller('governance')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  @Get('licenses')
  @VnsgRoles('CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async listLicenses(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.governanceService.listLicenses(user.tenantId));
  }

  @Post('licenses')
  @VnsgRoles('LICENSED_APPRAISER', 'DIRECTOR')
  public async createLicense(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateAppraiserLicenseSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin thẻ Thẩm định viên NĐ 78/2024 không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.createLicense(user.tenantId, user.userId, parsed.data),
    );
  }

  @Get('conflicts')
  @VnsgRoles('CS_ADMIN', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async listConflicts(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(await this.governanceService.listConflicts(user.tenantId));
  }

  @Post('conflicts')
  @VnsgRoles('QC_MANAGER', 'DIRECTOR')
  public async createConflict(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = CreateConflictEntitySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin đối tượng xung đột lợi ích không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    return buildSuccessEnvelope(
      await this.governanceService.createConflict(user.tenantId, user.userId, parsed.data),
    );
  }
}
