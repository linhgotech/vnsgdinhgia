import { Body, Controller, Get, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { EvaluateCalculationSchema, LockCalculationSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { CalculationsService } from './calculations.service';

@Controller('calculations')
@UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
export class CalculationsController {
  constructor(private readonly calculationsService: CalculationsService) {}

  @Get('case/:caseId')
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async listByCase(@Req() req: VnsgAuthenticatedRequest, @Param('caseId') caseId: string) {
    const user = req.vnsgUser!;
    const rows = await this.calculationsService.listByCase(user.tenantId, caseId);
    return buildSuccessEnvelope(rows);
  }

  @Post('evaluate')
  @VnsgRoles('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async evaluate(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = EvaluateCalculationSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông số tính toán Decimal không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const result = await this.calculationsService.evaluateAndSave(
      user.tenantId,
      user.userId,
      parsed.data,
    );
    return buildSuccessEnvelope(result);
  }

  @Post(':sheetId/lock')
  @VnsgRoles('APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR')
  public async lock(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('sheetId') sheetId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = LockCalculationSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu chốt bảng tính không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const locked = await this.calculationsService.lockCalculationSheet(
      user.tenantId,
      sheetId,
      user.userId,
      parsed.data.overrideJustification,
    );
    return buildSuccessEnvelope(locked);
  }
}
