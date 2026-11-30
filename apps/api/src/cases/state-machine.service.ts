import { HttpStatus, Injectable } from '@nestjs/common';
import {
  isValidForwardStageTransition,
  isValidReturnLoopTransition,
  type RelatedPartyDto,
  type VnsgCaseStage,
  type VnsgUserRole,
} from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

export interface StageTransitionContext {
  tenantId: string;
  caseId: string;
  targetStage: VnsgCaseStage;
  actorUserId: string;
  actorRole: VnsgUserRole;
  notes?: string;
  overrideJustification?: string;
}

@Injectable()
export class StateMachineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  public async assertNoConflictOfInterest(
    tenantId: string,
    parties: RelatedPartyDto[],
    actorUserId: string,
  ): Promise<void> {
    const hashes = parties.map((p) => ({
      party: p,
      hash: this.shield.crypto.deterministicLookupHash(p.identifierValue, tenantId),
    }));

    const existingConflicts = await this.prisma.vnsgConflictEntity.findMany({
      where: {
        tenantId,
        isActive: true,
        identifierHash: { in: hashes.map((h) => h.hash) },
      },
    });

    if (existingConflicts.length > 0) {
      const matchedHashes = new Set(existingConflicts.map((c) => c.identifierHash));
      const maskedMatches = hashes
        .filter((h) => matchedHashes.has(h.hash))
        .map((h) => ({
          relationRole: h.party.relationRole,
          identifierType: h.party.identifierType,
          maskedIdentifier: `***${h.party.identifierValue.slice(-4)}`,
        }));

      await this.shield.recordSecurityEvent({
        tenantId,
        eventType: 'CONFLICT_OF_INTEREST_BLOCKED',
        severity: 'HIGH',
        riskScore: 80,
        actorUserId,
        details: { matchedCount: existingConflicts.length, maskedMatches },
      });

      await this.shield.appendAuditRecord({
        tenantId,
        entityType: 'CONFLICT_CHECK',
        entityId: actorUserId,
        action: 'CONFLICT_OF_INTEREST_BLOCKED',
        actorUserId,
        payload: {
          legalRef: 'Luật Giá 16/2023/QH15',
          maskedMatches,
        },
      });

      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'CONFLICT_OF_INTEREST_BLOCKED',
        'Chặn khởi tạo hồ sơ do phát hiện xung đột lợi ích theo Luật Giá 16/2023/QH15.',
        'Luật Giá 16/2023/QH15',
        { maskedMatches },
      );
    }
  }

  public async transitionCaseStage(ctx: StageTransitionContext) {
    const valuationCase = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: ctx.caseId, tenantId: ctx.tenantId },
      include: {
        checklistItems: true,
        fieldInspections: true,
        comparableAssets: true,
        calculationSheets: { orderBy: { versionNo: 'desc' } },
        certificates: { orderBy: { issuedAt: 'desc' } },
      },
    });

    if (!valuationCase) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CASE_NOT_FOUND',
        'Không tìm thấy hồ sơ thẩm định giá trong phạm vi Tenant.',
      );
    }

    const currentStage = valuationCase.currentStage as VnsgCaseStage;
    const isForward = isValidForwardStageTransition(currentStage, ctx.targetStage);
    const isReturnLoop = isValidReturnLoopTransition(currentStage, ctx.targetStage);

    if (!isForward && !isReturnLoop) {
      throw new VnsgDomainException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_STAGE_TRANSITION',
        `Không cho phép chuyển trạng thái từ ${currentStage} sang ${ctx.targetStage}.`,
      );
    }

    if (isReturnLoop) {
      if (
        !['QC_MANAGER', 'LICENSED_APPRAISER', 'DEPUTY_DIRECTOR', 'DIRECTOR', 'SUPER_ADMIN', 'ROOT_ADMIN'].includes(
          ctx.actorRole,
        )
      ) {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'RETURN_LOOP_FORBIDDEN',
          'Chỉ QC/Trưởng phòng, Thẩm định viên hành nghề hoặc Giám đốc mới có quyền trả lại hồ sơ.',
        );
      }
      if (valuationCase.assignedAppraiserId && valuationCase.assignedAppraiserId === ctx.actorUserId) {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'SOD_VIOLATION',
          'Vi phạm nguyên tắc tách biệt trách nhiệm: người lập hồ sơ không được tự duyệt hoặc tự xử lý QA Tier 2.',
        );
      }
    }

    // =========================================================================
    // HARD GATES CHO TỪNG BƯỚC CHUYỂN TIẾN (STAGE 1 -> STAGE 7)
    // =========================================================================

    if (currentStage === 'STAGE_1_INTAKE_CONTRACT' && ctx.targetStage === 'STAGE_2_CHECKLIST_OCR') {
      if (!valuationCase.conflictCheckPassed) {
        throw new VnsgDomainException(
          HttpStatus.CONFLICT,
          'CONFLICT_CHECK_NOT_PASSED',
          'Hồ sơ chưa vượt qua kiểm tra xung đột lợi ích theo Luật Giá 16/2023/QH15.',
          'Luật Giá 16/2023/QH15',
        );
      }
    }

    if (currentStage === 'STAGE_2_CHECKLIST_OCR' && ctx.targetStage === 'STAGE_3_FIELD_SURVEY') {
      const mandatoryItems = valuationCase.checklistItems.filter((item) => item.isMandatory);
      const blockingItems = mandatoryItems.filter(
        (item) => item.status !== 'VERIFIED' && item.status !== 'WAIVED_BY_DIRECTOR',
      );
      if (mandatoryItems.length === 0 || blockingItems.length > 0) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CHECKLIST_HARD_GATE_BLOCKED',
          `Còn ${blockingItems.length} tài liệu bắt buộc chưa đạt trạng thái VERIFIED hoặc WAIVED_BY_DIRECTOR.`,
          'Thông tư 30/2024/TT-BTC',
          {
            missingItems: blockingItems.map((b) => ({
              id: b.id,
              itemCode: b.itemCode,
              itemName: b.itemName,
              status: b.status,
            })),
          },
        );
      }
    }

    if (currentStage === 'STAGE_3_FIELD_SURVEY' && ctx.targetStage === 'STAGE_4_MARKET_COMPDB') {
      const latestInspection = valuationCase.fieldInspections[0];
      const photos = Array.isArray(latestInspection?.photosMetadataJson)
        ? (latestInspection.photosMetadataJson as Array<{ watermarkApplied?: boolean }>)
        : [];
      const watermarkedPhotos = photos.filter((p) => p.watermarkApplied === true);

      if (
        !latestInspection ||
        !latestInspection.guideSignatureKey ||
        watermarkedPhotos.length < VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_field_survey_photos
      ) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'FIELD_SURVEY_HARD_GATE_BLOCKED',
          `Thiếu biên bản khảo sát hiện trường hợp lệ (yêu cầu tọa độ GPS, tối thiểu ${VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_field_survey_photos} ảnh có Watermark và chữ ký người dẫn khảo sát).`,
          'Thông tư 30/2024/TT-BTC',
        );
      }
    }

    if (currentStage === 'STAGE_4_MARKET_COMPDB' && ctx.targetStage === 'STAGE_5_CALCULATION_AUTODOC') {
      const verifiedComps = valuationCase.comparableAssets.filter(
        (comp) =>
          comp.evidenceVerified &&
          Boolean(comp.evidenceUrl || comp.evidenceStorageKey) &&
          comp.evidenceSurveyNote.trim().length >= 10,
      );
      const minRequired = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_verified_comparables_tt31;
      if (verifiedComps.length < minRequired) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'INSUFFICIENT_VERIFIED_COMPARABLES_TT31',
          `Yêu cầu tối thiểu ${minRequired} Tài sản so sánh có đầy đủ bằng chứng kiểm chứng nguồn tin theo Thông tư 31/2024/TT-BTC (hiện có ${verifiedComps.length}/${minRequired}).`,
          'Thông tư 31/2024/TT-BTC',
          { verifiedCount: verifiedComps.length, minRequired },
        );
      }
    }

    if (currentStage === 'STAGE_5_CALCULATION_AUTODOC' && ctx.targetStage === 'STAGE_6_QA_SIGNING') {
      const latestSheet = valuationCase.calculationSheets[0];
      if (!latestSheet || !latestSheet.isLocked) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CALCULATION_NOT_LOCKED',
          'Bảng tính No-Excel phải được chốt (Locked) trước khi chuyển sang Kiểm soát chất lượng 3 tầng.',
          'Thông tư 32 & 42/2024/TT-BTC',
        );
      }
      const alerts = Array.isArray(latestSheet.complianceAlertsJson)
        ? latestSheet.complianceAlertsJson
        : [];
      const minLen = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.override_justification_min_length;
      const justification = ctx.overrideJustification ?? latestSheet.overrideJustification ?? '';
      if (alerts.length > 0 && justification.trim().length < minLen) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CALCULATION_ALERTS_REQUIRE_JUSTIFICATION',
          `Bảng tính có ${alerts.length} cảnh báo ngưỡng điều chỉnh/ngoại lai; bắt buộc nhập giải trình chuyên môn tối thiểu ${minLen} ký tự.`,
          'Thông tư 32 & 42/2024/TT-BTC',
          { alerts },
        );
      }
    }

    if (currentStage === 'STAGE_6_QA_SIGNING' && ctx.targetStage === 'STAGE_7_ARCHIVE_FLYWHEEL') {
      if (valuationCase.assignedAppraiserId && valuationCase.assignedAppraiserId === ctx.actorUserId) {
        throw new VnsgDomainException(
          HttpStatus.FORBIDDEN,
          'SOD_VIOLATION',
          'Người lập hồ sơ không được tự phê duyệt hoàn tất QA & Phát hành (Segregation of Duties).',
        );
      }
      const issuedCert = valuationCase.certificates.find((c) => c.status === 'ISSUED');
      if (!issuedCert) {
        throw new VnsgDomainException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'CERTIFICATE_NOT_ISSUED',
          'Cần hoàn tất ký số và phát hành Chứng thư hợp lệ (kèm kiểm tra thẻ TĐV NĐ 78/2024) trước khi chuyển sang lưu trữ WORM 10 năm.',
          'Nghị định 78/2024/NĐ-CP & Thông tư 30/2024/TT-BTC',
        );
      }
    }

    const stageHoursMap = VNSG_LEGAL_THRESHOLDS.sla_thresholds_hours as Record<string, number>;
    const nextSlaHours = stageHoursMap[ctx.targetStage] ?? 12;
    const nextDeadline = new Date(Date.now() + nextSlaHours * 3600 * 1000);

    const updated = await this.prisma.vnsgValuationCase.update({
      where: { id: valuationCase.id },
      data: {
        currentStage: ctx.targetStage,
        slaDeadlineAt: nextDeadline,
        ...(ctx.targetStage === 'STAGE_7_ARCHIVE_FLYWHEEL' ? { completedAt: new Date() } : {}),
      },
    });

    await this.prisma.vnsgApprovalLog.create({
      data: {
        tenantId: ctx.tenantId,
        caseId: valuationCase.id,
        actorUserId: ctx.actorUserId,
        actorRole: ctx.actorRole,
        qaTier: isReturnLoop ? 'TIER_2_QC_RETURN' : 'WORKFLOW_GATE',
        action: isReturnLoop ? 'RETURNED' : 'TRANSITION_APPROVED',
        fromStage: currentStage,
        toStage: ctx.targetStage,
        comments: ctx.notes ?? null,
      },
    });

    const auditEntry = await this.shield.appendAuditRecord({
      tenantId: ctx.tenantId,
      entityType: 'VALUATION_CASE',
      entityId: valuationCase.id,
      action: isReturnLoop ? 'STAGE_RETURN_LOOP' : 'STAGE_TRANSITION',
      actorUserId: ctx.actorUserId,
      payload: {
        caseCode: valuationCase.caseCode,
        fromStage: currentStage,
        toStage: ctx.targetStage,
        actorRole: ctx.actorRole,
        notes: ctx.notes ?? null,
      },
    });

    return {
      valuationCase: updated,
      auditRecordHash: auditEntry.recordHash,
    };
  }
}
