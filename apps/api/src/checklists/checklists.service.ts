import crypto from 'node:crypto';
import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import type {
  UpdateChecklistItemDto,
  UploadChecklistDocumentDto,
  VnsgUserRole,
} from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { AuthService } from '../auth/auth.service';
import { VnsgShieldService } from '../shield/shield.service';
import { NotificationsService } from '../notifications/notifications.service';
import { validateAndExtractChecklistDocument } from './document-ocr-validator';

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly shield: VnsgShieldService,
    @Optional() private readonly notifications?: NotificationsService,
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
      if (
        actorRole !== 'DIRECTOR' &&
        actorRole !== 'DEPUTY_DIRECTOR' &&
        actorRole !== 'SUPER_ADMIN' &&
        actorRole !== 'ROOT_ADMIN'
      ) {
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

    if (
      dto.status === 'WAIVED_BY_DIRECTOR' ||
      dto.status === 'VERIFIED' ||
      dto.status === 'REJECTED'
    ) {
      await this.shield.appendAuditRecord({
        tenantId,
        entityType: 'CHECKLIST_ITEM',
        entityId: item.id,
        action: `CHECKLIST_${dto.status}`,
        actorUserId,
        payload: {
          caseId: item.caseId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          reason:
            dto.status === 'WAIVED_BY_DIRECTOR'
              ? dto.waiverReason ?? null
              : dto.status === 'REJECTED'
                ? dto.rejectionReason ?? null
                : dto.verificationNote?.trim() || null,
          waiverReason: dto.waiverReason ?? null,
          rejectionReason: dto.rejectionReason ?? null,
          verificationNote: dto.verificationNote?.trim() || null,
        },
      });
    }

    await this.notifications?.dispatch({
      tenantId,
      targetRoles:
        dto.status === 'REJECTED'
          ? ['CS_ADMIN', 'CLIENT_BANK', 'APPRAISER_STAFF', 'DIRECTOR']
          : ['APPRAISER_STAFF', 'DIRECTOR'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: item.caseId,
      category: 'CHECKLIST_UPDATED',
      severity: dto.status === 'REJECTED' ? 'WARNING' : 'INFO',
      title: `Checklist "${item.itemCode}" cập nhật sang ${dto.status}`,
      message: `${item.itemName}${dto.rejectionReason ? ` — ${dto.rejectionReason}` : ''}`,
      targetUrl: `/cases/${item.caseId}?tab=checklist`,
    });

    return updated;
  }

  /**
   * Nghiệp vụ Up file chứng từ theo bước + Kiểm tra tính hợp lệ chống up sai file + Bóc tách OCR & Tự động Autofill
   */
  public async uploadAndValidateDocument(
    tenantId: string,
    itemId: string,
    actorUserId: string,
    dto: UploadChecklistDocumentDto,
  ) {
    const item = await this.prisma.vnsgCaseChecklistItem.findFirst({
      where: { id: itemId, tenantId },
    });
    if (!item) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CHECKLIST_ITEM_NOT_FOUND',
        'Không tìm thấy hạng mục checklist trong tổ chức.',
      );
    }

    const analysis = validateAndExtractChecklistDocument({
      itemCode: item.itemCode,
      itemName: item.itemName,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      contentBase64: dto.contentBase64,
      extractedTextHint: dto.extractedTextHint,
    });

    if (!analysis.valid) {
      await this.shield.appendAuditRecord({
        tenantId,
        entityType: 'CHECKLIST_ITEM',
        entityId: item.id,
        action: 'CHECKLIST_UPLOAD_MISMATCH_BLOCKED',
        actorUserId,
        payload: {
          caseId: item.caseId,
          itemCode: item.itemCode,
          fileName: dto.fileName,
          detectedCategory: analysis.detectedCategory,
          expectedCategory: analysis.expectedCategory,
        },
      });
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'DOCUMENT_MISMATCH_REJECTED',
        analysis.rejectionReason ??
          `Chứng từ "${dto.fileName}" không khớp với yêu cầu "${item.itemName}". Vui lòng tải đúng chứng từ hợp lệ.`,
        'Thông tư 30/2024/TT-BTC',
        {
          detectedCategory: analysis.detectedCategory,
          expectedCategory: analysis.expectedCategory,
          fileName: dto.fileName,
          itemCode: item.itemCode,
        },
      );
    }

    const fileHash = crypto
      .createHash('sha256')
      .update(dto.contentBase64.slice(0, 50_000), 'utf8')
      .digest('hex')
      .slice(0, 16);
    const storageKey = `legal-docs/${tenantId}/${item.caseId}/${item.itemCode}-${fileHash}-${dto.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const updated = await this.prisma.vnsgCaseChecklistItem.update({
      where: { id: item.id },
      data: {
        status: 'SUBMITTED',
        fileStorageKey: storageKey,
        ocrExtractedJson: analysis.extractedFields as object,
        ocrConfidenceScore: analysis.confidenceScore,
        rejectionReason: null,
      },
    });

    // Tự động Autofill dữ liệu OCR bóc tách được vào vnsg_asset_profiles của Hồ sơ hiện tại
    const profile = await this.prisma.vnsgAssetProfile.findUnique({
      where: { caseId: item.caseId },
    });
    if (profile) {
      const mergedFields = {
        ...(profile.extractedFieldsJson as Record<string, unknown>),
        ...analysis.extractedFields,
      };
      const mergedConf = {
        ...(profile.fieldConfidenceJson as Record<string, unknown>),
        [item.itemCode]: analysis.confidenceScore,
      };
      await this.prisma.vnsgAssetProfile.update({
        where: { id: profile.id },
        data: {
          ...(analysis.autofillAddressFull ? { addressFull: analysis.autofillAddressFull } : {}),
          extractedFieldsJson: mergedFields as object,
          fieldConfidenceJson: mergedConf as object,
        },
      });
    }

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'CHECKLIST_ITEM',
      entityId: item.id,
      action: 'CHECKLIST_UPLOAD_OCR_VERIFIED',
      actorUserId,
      payload: {
        caseId: item.caseId,
        itemCode: item.itemCode,
        fileName: dto.fileName,
        confidenceScore: analysis.confidenceScore,
        autofilledKeys: Object.keys(analysis.extractedFields),
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['APPRAISER_STAFF', 'QC_MANAGER', 'DIRECTOR', 'DEPUTY_DIRECTOR'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: item.caseId,
      category: 'CHECKLIST_OCR_READY',
      severity: 'INFO',
      title: `Chứng từ "${item.itemCode}" đã qua kiểm tra & OCR tự động`,
      message: `${dto.fileName} (${Math.round(analysis.confidenceScore * 100)}% khớp) — Sẵn sàng rà soát duyệt.`,
      targetUrl: `/cases/${item.caseId}?tab=checklist`,
    });

    return {
      item: updated,
      ocrValidation: analysis,
      storageKey,
    };
  }
}
