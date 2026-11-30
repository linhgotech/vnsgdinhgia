import crypto from 'node:crypto';
import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { IssueCertificateDto, VnsgUserRole } from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { AuthService } from '../auth/auth.service';
import { VnsgShieldService } from '../shield/shield.service';
import { NotificationsService } from '../notifications/notifications.service';

export function addCalendarMonths(baseDate: Date, months: number): Date {
  const result = new Date(baseDate.getTime());
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

export function addCalendarYears(baseDate: Date, years: number): Date {
  const result = new Date(baseDate.getTime());
  result.setUTCFullYear(result.getUTCFullYear() + years);
  return result;
}

@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly shield: VnsgShieldService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  public async listTenantCertificates(tenantId: string) {
    return this.prisma.vnsgCertificate.findMany({
      where: { tenantId },
      include: {
        valuationCase: { select: { caseCode: true, assetName: true, assetClass: true, clientName: true } },
        appraiserLicense: { select: { licenseNumber: true } },
      },
      orderBy: { issuedAt: 'desc' },
    });
  }

  public async revokeCertificate(
    tenantId: string,
    certificateId: string,
    actorUserId: string,
    revocationReason: string,
  ) {
    const cert = await this.prisma.vnsgCertificate.findFirst({
      where: { id: certificateId, tenantId },
    });
    if (!cert) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'CERTIFICATE_NOT_FOUND', 'Không tìm thấy Chứng thư.');
    }
    const updated = await this.prisma.vnsgCertificate.update({
      where: { id: cert.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
        revocationReason,
      },
    });
    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CERTIFICATE',
      entityId: cert.id,
      action: 'CERTIFICATE_REVOKED',
      actorUserId,
      payload: {
        certificateNumber: cert.certificateNumber,
        revocationReason,
      },
    });
    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['CLIENT_BANK', 'DIRECTOR', 'CS_ADMIN', 'ROOT_ADMIN'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: cert.caseId,
      category: 'CERTIFICATE_REVOKED',
      severity: 'WARNING',
      title: `Chứng thư ${cert.certificateNumber} đã bị thu hồi`,
      message: revocationReason,
      targetUrl: '/certificates',
    });
    return updated;
  }

  public async issueCertificate(
    tenantId: string,
    actorUserId: string,
    actorRole: VnsgUserRole,
    dto: IssueCertificateDto,
  ) {
    if (
      actorRole !== 'DIRECTOR' &&
      actorRole !== 'DEPUTY_DIRECTOR' &&
      actorRole !== 'LICENSED_APPRAISER' &&
      actorRole !== 'SUPER_ADMIN' &&
      actorRole !== 'ROOT_ADMIN'
    ) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'SIGNING_ROLE_REQUIRED',
        'Chỉ Thẩm định viên hành nghề hoặc Giám đốc mới có quyền ký phát hành Chứng thư.',
      );
    }

    const valuationCase = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: dto.caseId, tenantId },
      include: {
        calculationSheets: { where: { isLocked: true }, orderBy: { versionNo: 'desc' }, take: 1 },
      },
    });

    if (!valuationCase) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CASE_NOT_FOUND',
        'Không tìm thấy hồ sơ để phát hành Chứng thư.',
      );
    }

    // 1. Segregation of Duties: Cấm người lập hồ sơ tự ký phát hành
    if (valuationCase.assignedAppraiserId && valuationCase.assignedAppraiserId === actorUserId) {
      await this.shield.recordSecurityEvent({
        tenantId,
        eventType: 'SOD_VIOLATION_ATTEMPT',
        severity: 'HIGH',
        riskScore: 85,
        actorUserId,
        details: { caseId: valuationCase.id, action: 'ISSUE_CERTIFICATE' },
      });
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'SOD_VIOLATION',
        'Vi phạm nguyên tắc tách biệt trách nhiệm: người lập hồ sơ không được tự ký phát hành Chứng thư.',
      );
    }

    // 2. Xác thực MFA TOTP bắt buộc
    const mfaOk = await this.authService.verifyUserMfa(tenantId, actorUserId, dto.directorMfaTotp);
    if (!mfaOk) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'MFA_REQUIRED_FOR_SIGNING',
        'Mã xác thực MFA TOTP không hợp lệ khi ký phát hành Chứng thư.',
      );
    }

    // 3. Nghị định 78/2024/NĐ-CP: Xác thực thẻ Thẩm định viên hành nghề còn hiệu lực
    const license = await this.prisma.vnsgAppraiserLicense.findFirst({
      where: { id: dto.appraiserLicenseId, tenantId },
    });
    const now = new Date();
    if (!license || license.status !== 'ACTIVE' || license.validTo < now || license.validFrom > now) {
      await this.shield.recordSecurityEvent({
        tenantId,
        eventType: 'EXPIRED_APPRAISER_LICENSE_SIGN_ATTEMPT',
        severity: 'CRITICAL',
        riskScore: 95,
        actorUserId,
        details: { licenseId: dto.appraiserLicenseId, status: license?.status ?? 'MISSING' },
      });
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'APPRAISER_LICENSE_INVALID_ND78',
        'Thẻ Thẩm định viên về giá hết hạn, bị đình chỉ hoặc không thuộc danh sách hành nghề hợp lệ của Bộ Tài chính theo Nghị định 78/2024/NĐ-CP.',
        'Nghị định 78/2024/NĐ-CP',
      );
    }

    // 4. Luật Giá 16/2023/QH15: Giới hạn hiệu lực Chứng thư tối đa 06 tháng kể từ valuation_date
    const maxMonths = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.max_certificate_validity_months;
    const maxAllowedValidUntil = addCalendarMonths(valuationCase.valuationDate, maxMonths);
    const requestedValidUntil = new Date(dto.validUntilIso);
    if (requestedValidUntil > maxAllowedValidUntil || requestedValidUntil <= valuationCase.valuationDate) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CERTIFICATE_VALIDITY_EXCEEDS_6_MONTHS',
        `Thời hạn hiệu lực Chứng thư tối đa không quá ${maxMonths} tháng kể từ thời điểm thẩm định giá theo Luật Giá 16/2023/QH15.`,
        'Luật Giá 16/2023/QH15',
        {
          valuationDate: valuationCase.valuationDate.toISOString(),
          maxAllowedValidUntil: maxAllowedValidUntil.toISOString(),
        },
      );
    }

    const lockedSheet = valuationCase.calculationSheets[0];
    if (!lockedSheet) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'CALCULATION_NOT_LOCKED',
        'Cần có bảng tính đã chốt trước khi phát hành Chứng thư.',
      );
    }

    const tenant = await this.prisma.vnsgTenant.update({
      where: { id: tenantId },
      data: { certificateSequence: { increment: 1 } },
    });

    const yearShort = String(now.getUTCFullYear()).slice(-2);
    const seqPadded = String(tenant.certificateSequence).padStart(5, '0');
    const certificateNumber = `${yearShort}${seqPadded}/CT-${tenant.code}`;
    const verificationCode = `VNSG-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const concludedVal = new Decimal(lockedSheet.concludedTotalValueVnd.toString());
    const pdfStorageKey = `worm/${tenant.code}/${valuationCase.caseCode}/${verificationCode}.pdf`;
    const pdfSha256 = crypto
      .createHash('sha256')
      .update(`${certificateNumber}:${valuationCase.id}:${concludedVal.toFixed(4)}:${dto.digitalSignatureHash}`)
      .digest('hex');

    const qrSignature = this.shield.qrSigner.signCertificatePayload({
      certificateNumber,
      verificationCode,
      tenantId,
      caseId: valuationCase.id,
      valuationDateIso: valuationCase.valuationDate.toISOString(),
      issuedAtIso: now.toISOString(),
      validUntilIso: requestedValidUntil.toISOString(),
      pdfSha256,
    });

    const wormRetentionUntil = addCalendarYears(
      now,
      VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_archive_retention_years,
    );

    const certificate = await this.prisma.vnsgCertificate.create({
      data: {
        tenantId,
        caseId: valuationCase.id,
        appraiserLicenseId: license.id,
        certificateNumber,
        verificationCode,
        qrEd25519Signature: qrSignature,
        valuationDate: valuationCase.valuationDate,
        issuedAt: now,
        validUntil: requestedValidUntil,
        concludedValueVnd: concludedVal.toFixed(4),
        pdfStorageKey,
        pdfSha256,
        wormArchiveKey: `worm/${tenant.code}/bundles/${valuationCase.caseCode}-10y.zip`,
        wormRetentionUntil,
        digitalSignatureHash: dto.digitalSignatureHash,
        publicDisplayMasked: dto.publicDisplayMasked,
        status: 'ISSUED',
      },
    });

    await this.prisma.vnsgValuationCase.update({
      where: { id: valuationCase.id },
      data: { finalConcludedValueVnd: concludedVal.toFixed(4) },
    });

    const audit = await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CERTIFICATE',
      entityId: certificate.id,
      action: 'CERTIFICATE_ISSUED_WORM_10Y',
      actorUserId,
      payload: {
        certificateNumber,
        verificationCode,
        licenseNumber: license.licenseNumber,
        validUntil: requestedValidUntil.toISOString(),
        wormRetentionUntil: wormRetentionUntil.toISOString(),
        pdfSha256,
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['CLIENT_BANK', 'DIRECTOR', 'CS_ADMIN', 'APPRAISER_STAFF', 'ROOT_ADMIN'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: valuationCase.id,
      category: 'CERTIFICATE_ISSUED',
      severity: 'SUCCESS',
      title: `Đã phát hành Chứng thư ${certificateNumber}`,
      message: `Hồ sơ ${valuationCase.caseCode} đã ký số thành công (Mã QR: ${verificationCode}).`,
      targetUrl: '/certificates',
    });

    const env = getVnsgEnv();
    return {
      certificate,
      publicVerifyUrl: this.shield.qrSigner.buildPublicVerifyUrl(
        env.NEXT_PUBLIC_SITE_URL,
        verificationCode,
        qrSignature,
      ),
      auditRecordHash: audit.recordHash,
    };
  }

  public async verifyPublicCertificate(
    verificationCode: string,
    presentedSignature?: string,
    sourceIp?: string,
  ) {
    const cert = await this.prisma.vnsgCertificate.findUnique({
      where: { verificationCode },
      include: {
        tenant: { select: { legalName: true, taxCode: true, mofCertificateNo: true } },
        appraiserLicense: { select: { licenseNumber: true, user: { select: { fullName: true } } } },
        valuationCase: { select: { assetClass: true, assetName: true, valuationPurpose: true } },
      },
    });

    if (!cert) {
      await this.shield
        .recordSecurityEvent({
          eventType: 'QR_UNKNOWN_CODE_LOOKUP',
          severity: 'MEDIUM',
          riskScore: 45,
          sourceIp: sourceIp ?? null,
          details: { verificationCode },
        })
        .catch(() => undefined);

      return {
        verificationState: 'INVALID_OR_TAMPERED' as const,
        message: 'Không tìm thấy Chứng thư thẩm định giá hoặc mã QR không hợp lệ.',
      };
    }

    const signatureToCheck = presentedSignature ?? cert.qrEd25519Signature;
    const cryptoValid = this.shield.qrSigner.verifyCertificatePayload(
      {
        certificateNumber: cert.certificateNumber,
        verificationCode: cert.verificationCode,
        tenantId: cert.tenantId,
        caseId: cert.caseId,
        valuationDateIso: cert.valuationDate.toISOString(),
        issuedAtIso: cert.issuedAt.toISOString(),
        validUntilIso: cert.validUntil.toISOString(),
        pdfSha256: cert.pdfSha256,
      },
      signatureToCheck,
    );

    if (!cryptoValid) {
      await this.shield
        .recordSecurityEvent({
          tenantId: cert.tenantId,
          eventType: 'QR_TAMPER_DETECTED',
          severity: 'CRITICAL',
          riskScore: 95,
          sourceIp: sourceIp ?? null,
          details: { verificationCode, certificateNumber: cert.certificateNumber },
        })
        .catch(() => undefined);

      return {
        verificationState: 'INVALID_OR_TAMPERED' as const,
        message: 'CHỨNG THƯ KHÔNG HỢP LỆ HOẶC CÓ DẤU HIỆU GIẢ MẠO CHỮ KÝ SỐ ED25519.',
      };
    }

    const now = new Date();
    let verificationState: 'VALID' | 'EXPIRED' | 'REVOKED' = 'VALID';
    if (cert.status === 'REVOKED') {
      verificationState = 'REVOKED';
    } else if (cert.validUntil < now) {
      verificationState = 'EXPIRED';
    }

    return {
      verificationState,
      certificateNumber: cert.certificateNumber,
      verificationCode: cert.verificationCode,
      issuingFirm: cert.tenant.legalName,
      issuingFirmTaxCode: cert.tenant.taxCode,
      mofCertificateNo: cert.tenant.mofCertificateNo,
      appraiserName: cert.appraiserLicense.user.fullName,
      appraiserLicenseNumber: cert.appraiserLicense.licenseNumber,
      assetClass: cert.valuationCase.assetClass,
      assetSummary: cert.publicDisplayMasked
        ? `${cert.valuationCase.assetName.slice(0, 24)}***`
        : cert.valuationCase.assetName,
      valuationDate: cert.valuationDate.toISOString(),
      issuedAt: cert.issuedAt.toISOString(),
      validUntil: cert.validUntil.toISOString(),
      pdfSha256Short: `${cert.pdfSha256.slice(0, 12)}...${cert.pdfSha256.slice(-8)}`,
      revocationReason: cert.status === 'REVOKED' ? cert.revocationReason : null,
      legalBasis: 'Luật Giá 16/2023/QH15 · Nghị định 78/2024/NĐ-CP · Thông tư 30/2024/TT-BTC',
    };
  }
}
