import { Body, Controller, Get, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { IssueCertificateSchema, RevokeCertificateSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from '../auth/auth.guards';
import { CertificatesService } from './certificates.service';

@Controller()
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @Get('certificates')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('CLIENT_BANK', 'CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async list(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const rows = await this.certificatesService.listTenantCertificates(user.tenantId);
    return buildSuccessEnvelope(rows);
  }

  @Post('certificates/issue')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR')
  public async issue(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = IssueCertificateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Thông tin phát hành Chứng thư không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const user = req.vnsgUser!;
    const result = await this.certificatesService.issueCertificate(
      user.tenantId,
      user.userId,
      user.role,
      parsed.data,
    );
    return buildSuccessEnvelope(result);
  }

  @Post('certificates/:id/revoke')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('DEPUTY_DIRECTOR', 'DIRECTOR')
  public async revoke(
    @Req() req: VnsgAuthenticatedRequest,
    @Param('id') certificateId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = RevokeCertificateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Cần lý do thu hồi Chứng thư tối thiểu 15 ký tự.',
      );
    }
    const user = req.vnsgUser!;
    const result = await this.certificatesService.revokeCertificate(
      user.tenantId,
      certificateId,
      user.userId,
      parsed.data.revocationReason,
    );
    return buildSuccessEnvelope(result);
  }

  @Get('public/verify/:code')
  public async verifyPublic(
    @Param('code') code: string,
    @Query('sig') sig: string | undefined,
    @Req() req: Request,
  ) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const result = await this.certificatesService.verifyPublicCertificate(code, sig, ip);
    return buildSuccessEnvelope(result);
  }
}
