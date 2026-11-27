import { HttpStatus, Injectable } from '@nestjs/common';
import type { UpdateChecklistItemDto, VnsgUserRole } from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { AuthService } from '../auth/auth.service';
import { VnsgShieldService } from '../shield/shield.service';

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly shield: VnsgShieldService,
  ) {}

  public async updateChecklistItem(
    tenantId: string,
    itemId: string,
    actorUserId: string,
    actorRole: VnsgUserRole,
    dto: UpdateChecklistItemDto,
  ) {
    const item = await this.prisma.vnsgCaseChecklistItem.findFirst({
      where: { id: itemId, tenantId },
    });
    if (!item) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CHECKLIST_ITEM_NOT_FOUND',
        'Không tìm thấy hạng mục checklist trong Tenant.',
      );
    }

    if (dto.status === 'WAIVED_BY_DIRECTOR') {
      if (actorRole !== 'DIRECTOR' && actorRole !== 'SUPER_ADMIN') {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'DIRECTOR_ROLE_REQUIRED',
          'Chỉ Giám đốc mới được cấp lệnh miễn trừ tài liệu WAIVED_BY_DIRECTOR.',
        );
      }
      if (!item.allowDirectorWaiver) {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'NON_WAIVABLE_STATUTORY_DOCUMENT',
          `Tài liệu pháp lý cốt lõi "${item.itemName}" không được phép miễn trừ.`,
          'Thông tư 30/2024/TT-BTC',
        );
      }
      const minLen = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.director_waiver_min_reason_length;
      if (!dto.waiverReason || dto.waiverReason.trim().length < minLen) {
        throw new VnsgDomainException(
          HttpStatus.BAD_REQUEST,
          'WAIVER_REASON_REQUIRED',
          `Lệnh miễn trừ Giám đốc bắt buộc lý do tối thiểu ${minLen} ký tự.`,
        );
      }
      const mfaOk = await this.authService.verifyUserMfa(tenantId, actorUserId, dto.mfaTotpCode);
      if (!mfaOk) {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'DIRECTOR_MFA_REQUIRED',
          'Cần mã xác thực MFA TOTP hợp lệ của Giám đốc để ký lệnh miễn trừ.',
        );
      }
    }

    if (dto.status === 'REJECTED' && !dto.rejectionReason) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'REJECTION_REASON_REQUIRED',
        'Cần ghi rõ lý do từ chối tài liệu checklist.',
      );
    }

    const updated = await this.prisma.vnsgCaseChecklistItem.update({
      where: { id: item.id },
      data: {
        status: dto.status,
        ...(dto.fileStorageKey !== undefined ? { fileStorageKey: dto.fileStorageKey } : {}),
        ...(dto.ocrExtractedJson !== undefined
          ? { ocrExtractedJson: dto.ocrExtractedJson as object }
          : {}),
        ...(dto.ocrConfidenceScore !== undefined
          ? { ocrConfidenceScore: dto.ocrConfidenceScore }
          : {}),
        ...(dto.rejectionReason !== undefined ? { rejectionReason: dto.rejectionReason } : {}),
        ...(dto.status === 'WAIVED_BY_DIRECTOR'
          ? { waiverReason: dto.waiverReason, waivedByDirectorId: actorUserId }
          : {}),
        ...(dto.status === 'VERIFIED' ? { verifiedAt: new Date() } : {}),
      },
    });

    // Zero-Reentry: Tự động gộp các trường OCR đã trích xuất vào vnsg_asset_profiles
    if (dto.ocrExtractedJson && Object.keys(dto.ocrExtractedJson).length > 0) {
      const profile = await this.prisma.vnsgAssetProfile.findUnique({
        where: { caseId: item.caseId },
      });
      if (profile) {
        const mergedFields = {
          ...(profile.extractedFieldsJson as Record<string, unknown>),
          ...dto.ocrExtractedJson,
        };
        const mergedConf = {
          ...(profile.fieldConfidenceJson as Record<string, unknown>),
          [item.itemCode]: dto.ocrConfidenceScore ?? 1,
        };
        await this.prisma.vnsgAssetProfile.update({
          where: { id: profile.id },
          data: {
            extractedFieldsJson: mergedFields as object,
            fieldConfidenceJson: mergedConf as object,
          },
        });
      }
    }

    if (dto.status === 'WAIVED_BY_DIRECTOR' || dto.status === 'VERIFIED') {
      await this.shield.appendAuditRecord({
        tenantId,
        entityType: 'CHECKLIST_ITEM',
        entityId: item.id,
        action: `CHECKLIST_${dto.status}`,
        actorUserId,
        payload: {
          caseId: item.caseId,
          itemCode: item.itemCode,
          waiverReason: dto.waiverReason ?? null,
        },
      });
    }

    return updated;
  }
}
