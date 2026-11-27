import { Body, Controller, Get, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { IssueCertificateSchema } from '@valuos/shared-types';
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

  @Post('certificates/issue')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('LICENSED_APPRAISER', 'DIRECTOR')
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
