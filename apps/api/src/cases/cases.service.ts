import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import type {
  CreateValuationCaseDto,
  SubmitFieldInspectionDto,
  VnsgAssetClass,
  VnsgSlaState,
  VnsgUserRole,
} from '@valuos/shared-types';
import { getChecklistTemplateForAsset, VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StateMachineService } from './state-machine.service';

@Injectable()
export class CasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    private readonly stateMachine: StateMachineService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  public computeSlaState(slaDeadlineAt: Date, currentStage: string): VnsgSlaState {
    const now = Date.now();
    const deadlineMs = slaDeadlineAt.getTime();
    if (now >= deadlineMs) {
      return 'BREACHED';
    }
    const stageHoursMap = VNSG_LEGAL_THRESHOLDS.sla_thresholds_hours as Record<string, number>;
    const totalStageMs = (stageHoursMap[currentStage] ?? 12) * 3600 * 1000;
    const remainingRatio = (deadlineMs - now) / totalStageMs;
    if (remainingRatio <= VNSG_LEGAL_THRESHOLDS.sla_warning_remaining_ratio) {
      return 'WARNING';
    }
    return 'ON_TRACK';
  }

  public async createCase(
    tenantId: string,
    actorUserId: string,
    dto: CreateValuationCaseDto,
  ) {
    // 1. Hard Gate Luật Giá 16/2023: Conflict-of-Interest Check
    await this.stateMachine.assertNoConflictOfInterest(
      tenantId,
      dto.relatedParties,
      actorUserId,
    );

    const existingCount = await this.prisma.vnsgValuationCase.count({ where: { tenantId } });
    const year = new Date().getFullYear();
    const caseCode = `VNSG-${year}-${String(existingCount + 1).padStart(4, '0')}`;

    const encryptedClientId = this.shield.crypto.encryptField(
      dto.clientTaxOrId,
      tenantId,
      'case:client_identifier',
    );

    const stage1Minutes = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.stage_1_intake_sla_minutes;
    const slaDeadlineAt = new Date(Date.now() + stage1Minutes * 60 * 1000);

    const coreAssetClasses = ['REAL_ESTATE', 'MACHINERY', 'VEHICLE', 'ENTERPRISE', 'INTANGIBLE'];
    const checklistItemsData = coreAssetClasses.includes(dto.assetClass)
      ? getChecklistTemplateForAsset(dto.assetClass as VnsgAssetClass).items
      : [
          { code: `${dto.assetClass}_LEGAL_OWNER`, name: 'Hồ sơ pháp lý chứng minh quyền sở hữu / quyền sử dụng tài sản', is_mandatory: true, allow_director_waiver: false },
          { code: `${dto.assetClass}_SPEC_TECH`, name: 'Hồ sơ thông số kỹ thuật / hiện trạng tài sản thẩm định', is_mandatory: true, allow_director_waiver: true },
          { code: `${dto.assetClass}_CONTRACT_REQ`, name: 'Hợp đồng / Giấy yêu cầu thẩm định giá & Bản kê tài sản', is_mandatory: true, allow_director_waiver: false },
        ];

    const createdCase = await this.prisma.vnsgValuationCase.create({
      data: {
        tenantId,
        caseCode,
        assetClass: dto.assetClass,
        assetName: dto.assetName,
        valuationPurpose: dto.valuationPurpose,
        valuationDate: new Date(dto.valuationDate),
        currentStage: 'STAGE_1_INTAKE_CONTRACT',
        slaDeadlineAt,
        clientName: dto.clientName,
        clientIdentifierEnc: encryptedClientId,
        conflictCheckPassed: true,
        conflictCheckedAt: new Date(),
        createdByUserId: actorUserId,
        assignedAppraiserId: dto.assignedAppraiserId ?? null,
        assetProfile: {
          create: {
            tenantId,
            assetClass: dto.assetClass,
            addressFull: dto.addressText ?? null,
            extractedFieldsJson: {},
            fieldConfidenceJson: {},
          },
        },
        checklistItems: {
          create: checklistItemsData.map((item) => ({
            tenantId,
            itemCode: item.code,
            itemName: item.name,
            isMandatory: item.is_mandatory,
            allowDirectorWaiver: item.allow_director_waiver,
            status: 'PENDING',
          })),
        },
      },
      include: {
        assetProfile: true,
        checklistItems: true,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'VALUATION_CASE',
      entityId: createdCase.id,
      action: 'CASE_CREATED_CONFLICT_CLEAR',
      actorUserId,
      payload: {
        caseCode,
        assetClass: dto.assetClass,
        valuationDate: dto.valuationDate,
        checklistCount: createdCase.checklistItems.length,
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['CS_ADMIN', 'APPRAISER_STAFF', 'DIRECTOR', 'ROOT_ADMIN'],
      targetUserIds: dto.assignedAppraiserId ? [dto.assignedAppraiserId] : undefined,
      excludeUserId: actorUserId,
      actorUserId,
      caseId: createdCase.id,
      category: 'CASE_CREATED',
      severity: 'ACTION_REQUIRED',
      title: `Hồ sơ mới ${caseCode} cần xử lý Checklist`,
      message: `${dto.assetName} (${dto.clientName}) đã vượt qua XĐLI và sẵn sàng cho Stage 2.`,
      targetUrl: `/cases/${createdCase.id}?tab=checklist`,
    });

    return createdCase;
  }

  public async listKanbanCases(tenantId: string) {
    const cases = await this.prisma.vnsgValuationCase.findMany({
      where: { tenantId },
      include: {
        checklistItems: { select: { id: true, isMandatory: true, status: true } },
        comparableAssets: { select: { id: true, evidenceVerified: true } },
        assignedAppraiser: { select: { id: true, fullName: true } },
      },
      orderBy: { slaDeadlineAt: 'asc' },
    });

    return cases.map((c) => {
      const mandatoryTotal = c.checklistItems.filter((i) => i.isMandatory).length;
      const mandatoryDone = c.checklistItems.filter(
        (i) => i.isMandatory && (i.status === 'VERIFIED' || i.status === 'WAIVED_BY_DIRECTOR'),
      ).length;
      const verifiedComps = c.comparableAssets.filter((x) => x.evidenceVerified).length;
      return {
        id: c.id,
        caseCode: c.caseCode,
        assetClass: c.assetClass,
        assetName: c.assetName,
        clientName: c.clientName,
        currentStage: c.currentStage,
        valuationDate: c.valuationDate.toISOString(),
        createdAt: c.createdAt.toISOString(),
        slaDeadlineAt: c.slaDeadlineAt,
        slaState: this.computeSlaState(c.slaDeadlineAt, c.currentStage),
        assignedAppraiser: c.assignedAppraiser,
        mandatoryChecklistProgress: `${mandatoryDone}/${mandatoryTotal}`,
        verifiedComparablesCount: verifiedComps,
        finalConcludedValueVnd: c.finalConcludedValueVnd?.toString() ?? null,
      };
    });
  }

  public async getCaseDetail(tenantId: string, caseId: string) {
    const record = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: caseId, tenantId },
      include: {
        assetProfile: true,
        checklistItems: { orderBy: { itemCode: 'asc' } },
        fieldInspections: { orderBy: { inspectedAt: 'desc' } },
        comparableAssets: { orderBy: { createdAt: 'asc' } },
        calculationSheets: { orderBy: { versionNo: 'desc' } },
        approvalLogs: { orderBy: { createdAt: 'desc' } },
        certificates: { orderBy: { issuedAt: 'desc' } },
      },
    });
    if (!record) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CASE_NOT_FOUND',
        'Không tìm thấy hồ sơ thẩm định giá.',
      );
    }
    return {
      ...record,
      slaState: this.computeSlaState(record.slaDeadlineAt, record.currentStage),
    };
  }

  public async submitFieldInspection(
    tenantId: string,
    actorUserId: string,
    dto: SubmitFieldInspectionDto,
  ) {
    const existing = await this.prisma.vnsgFieldInspection.findUnique({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: dto.idempotencyKey } },
    });
    if (existing) {
      return existing;
    }

    const valuationCase = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: dto.caseId, tenantId },
    });
    if (!valuationCase) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'CASE_NOT_FOUND',
        'Không tìm thấy hồ sơ để đồng bộ biên bản khảo sát.',
      );
    }

    const geoWarning =
      dto.gpsAccuracyMeters > VNSG_LEGAL_THRESHOLDS.statutory_guardrails.max_gps_accuracy_meters ||
      dto.photos.some((p) => !p.watermarkApplied);

    const created = await this.prisma.vnsgFieldInspection.create({
      data: {
        tenantId,
        caseId: dto.caseId,
        inspectorUserId: actorUserId,
        idempotencyKey: dto.idempotencyKey,
        latitude: dto.latitude,
        longitude: dto.longitude,
        gpsAccuracyMeters: dto.gpsAccuracyMeters,
        geoIntegrityWarning: geoWarning,
        guideFullName: dto.guideFullName,
        guideSignatureKey: dto.guideSignatureDataUrl,
        photosMetadataJson: dto.photos as object,
        fieldNotes: dto.fieldNotes ?? null,
        inspectedAt: new Date(dto.inspectedAtIso),
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'FIELD_INSPECTION',
      entityId: created.id,
      action: 'FIELD_INSPECTION_SYNCED',
      actorUserId,
      payload: {
        caseId: dto.caseId,
        photoCount: dto.photos.length,
        gpsAccuracyMeters: dto.gpsAccuracyMeters,
        geoWarning,
      },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR', 'ROOT_ADMIN'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId: dto.caseId,
      category: 'FIELD_SURVEY',
      severity: geoWarning ? 'WARNING' : 'INFO',
      title: `Biên bản khảo sát GPS mới — ${valuationCase.caseCode}`,
      message: `Đã đồng bộ ${dto.photos.length} ảnh Watermark (người dẫn: ${dto.guideFullName}).`,
      targetUrl: `/cases/${dto.caseId}?tab=survey`,
    });

    return created;
  }

  public async transition(
    tenantId: string,
    caseId: string,
    actorUserId: string,
    actorRole: VnsgUserRole,
    payload: { targetStage: string; notes?: string; overrideJustification?: string },
  ) {
    const res = await this.stateMachine.transitionCaseStage({
      tenantId,
      caseId,
      targetStage: payload.targetStage as never,
      actorUserId,
      actorRole,
      notes: payload.notes,
      overrideJustification: payload.overrideJustification,
    });

    const stageRouting: Record<string, { roles: VnsgUserRole[]; tab: string; label: string }> = {
      STAGE_2_CHECKLIST_OCR: { roles: ['CS_ADMIN', 'APPRAISER_STAFF', 'DIRECTOR'], tab: 'checklist', label: 'Stage 2 Checklist & OCR' },
      STAGE_3_FIELD_SURVEY: { roles: ['APPRAISER_STAFF', 'LICENSED_APPRAISER'], tab: 'survey', label: 'Stage 3 Khảo sát PWA' },
      STAGE_4_MARKET_COMPDB: { roles: ['APPRAISER_STAFF', 'QC_MANAGER'], tab: 'gis', label: 'Stage 4 TSSS & GIS' },
      STAGE_5_CALCULATION_AUTODOC: { roles: ['APPRAISER_STAFF', 'LICENSED_APPRAISER'], tab: 'calc', label: 'Stage 5 Tính giá Decimal' },
      STAGE_6_QA_SIGNING: { roles: ['QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR'], tab: 'qa', label: 'Stage 6 QA 3 Tầng & Ký số' },
      STAGE_7_ARCHIVE_FLYWHEEL: { roles: ['CLIENT_BANK', 'DIRECTOR', 'CS_ADMIN'], tab: 'worm', label: 'Stage 7 Lưu trữ WORM 10Y' },
    };
    const nextMeta = stageRouting[payload.targetStage];
    if (nextMeta) {
      await this.notifications?.dispatch({
        tenantId,
        targetRoles: [...nextMeta.roles, 'ROOT_ADMIN'],
        excludeUserId: actorUserId,
        actorUserId,
        caseId,
        category: 'STAGE_TRANSITION',
        severity: 'ACTION_REQUIRED',
        title: `Hồ sơ ${res.valuationCase.caseCode} chuyển sang ${nextMeta.label}`,
        message: `${res.valuationCase.assetName} đang chờ xử lý tại ${nextMeta.label}.`,
        targetUrl: `/cases/${caseId}?tab=${nextMeta.tab}`,
      });
    }

    return res;
  }

  public async getDashboardSummary(tenantId: string, actorUserId: string, actorRole: VnsgUserRole) {
    const [cases, certificatesCount] = await Promise.all([
      this.prisma.vnsgValuationCase.findMany({
        where: { tenantId },
        include: {
          checklistItems: { select: { isMandatory: true, status: true } },
          comparableAssets: { select: { evidenceVerified: true } },
          assignedAppraiser: { select: { id: true, fullName: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.vnsgCertificate.count({ where: { tenantId, status: 'ISSUED' } }),
    ]);

    const stageCounts: Record<string, number> = {
      STAGE_1_INTAKE_CONTRACT: 0,
      STAGE_2_CHECKLIST_OCR: 0,
      STAGE_3_FIELD_SURVEY: 0,
      STAGE_4_MARKET_COMPDB: 0,
      STAGE_5_CALCULATION_AUTODOC: 0,
      STAGE_6_QA_SIGNING: 0,
      STAGE_7_ARCHIVE_FLYWHEEL: 0,
    };
    const assetCounts: Record<string, number> = {
      REAL_ESTATE: 0,
      MACHINERY: 0,
      VEHICLE: 0,
      ENTERPRISE: 0,
      INTANGIBLE: 0,
    };

    let onTrack = 0;
    let warning = 0;
    let breached = 0;
    let totalConcludedVnd = 0;
    let myAssignedCount = 0;

    const bottlenecks: Array<{
      caseId: string;
      caseCode: string;
      assetName: string;
      slaState: VnsgSlaState;
      reason: string;
      stage: string;
    }> = [];

    for (const c of cases) {
      stageCounts[c.currentStage] = (stageCounts[c.currentStage] ?? 0) + 1;
      assetCounts[c.assetClass] = (assetCounts[c.assetClass] ?? 0) + 1;
      if (c.assignedAppraiserId === actorUserId || c.createdByUserId === actorUserId) {
        myAssignedCount += 1;
      }
      if (c.finalConcludedValueVnd) {
        totalConcludedVnd += Number(c.finalConcludedValueVnd.toString());
      }
      const sla = this.computeSlaState(c.slaDeadlineAt, c.currentStage);
      if (sla === 'BREACHED') breached += 1;
      else if (sla === 'WARNING') warning += 1;
      else onTrack += 1;

      const missingMandatory = c.checklistItems.filter(
        (i) => i.isMandatory && i.status !== 'VERIFIED' && i.status !== 'WAIVED_BY_DIRECTOR',
      ).length;
      const verifiedComps = c.comparableAssets.filter((x) => x.evidenceVerified).length;

      if (sla === 'BREACHED' || sla === 'WARNING' || missingMandatory > 0 || (c.currentStage === 'STAGE_4_MARKET_COMPDB' && verifiedComps < 3)) {
        const reason =
          sla === 'BREACHED'
            ? 'Hồ sơ quá hạn SLA — cần ưu tiên xử lý ngay'
            : missingMandatory > 0
              ? `Thiếu ${missingMandatory} tài liệu bắt buộc (Hard Gate Stage 2)`
              : c.currentStage === 'STAGE_4_MARKET_COMPDB' && verifiedComps < 3
                ? `Mới có ${verifiedComps}/3 TSSS có bằng chứng TT 31/2024`
                : 'Cảnh báo sắp chạm ngưỡng SLA (< 20% thời gian còn lại)';
        bottlenecks.push({
          caseId: c.id,
          caseCode: c.caseCode,
          assetName: c.assetName,
          slaState: sla,
          reason,
          stage: c.currentStage,
        });
      }
    }

    const totalCases = cases.length;
    const slaComplianceRate =
      totalCases === 0 ? 100 : Number((((totalCases - breached) / totalCases) * 100).toFixed(1));

    return {
      actorRole,
      totalCases,
      myAssignedCount,
      certificatesCount,
      totalConcludedBillionVnd: Number((totalConcludedVnd / 1_000_000_000).toFixed(2)),
      slaComplianceRate,
      slaBreakdown: { onTrack, warning, breached },
      stageCounts,
      assetCounts,
      bottlenecks: bottlenecks.slice(0, 6),
    };
  }

  public async runTier1QaAudit(tenantId: string, caseId: string, actorUserId: string) {
    const record = await this.getCaseDetail(tenantId, caseId);
    const checks: Array<{
      code: string;
      title: string;
      passed: boolean;
      detail: string;
      legalRef: string;
    }> = [];

    checks.push({
      code: 'QA_CONFLICT_LAW16',
      title: 'Kiểm tra Xung đột lợi ích độc lập',
      passed: record.conflictCheckPassed,
      detail: record.conflictCheckPassed
        ? 'Đã vượt qua bộ lọc xung đột lợi ích SHA-256.'
        : 'Chưa hoàn tất kiểm tra xung đột lợi ích.',
      legalRef: 'Luật Giá 16/2023/QH15',
    });

    const mandatoryItems = record.checklistItems.filter((i) => i.isMandatory);
    const missingMandatory = mandatoryItems.filter(
      (i) => i.status !== 'VERIFIED' && i.status !== 'WAIVED_BY_DIRECTOR',
    );
    checks.push({
      code: 'QA_CHECKLIST_TT30',
      title: 'Đầy đủ hồ sơ pháp lý bắt buộc',
      passed: mandatoryItems.length > 0 && missingMandatory.length === 0,
      detail:
        missingMandatory.length === 0
          ? `Đạt ${mandatoryItems.length}/${mandatoryItems.length} tài liệu pháp lý bắt buộc.`
          : `Còn thiếu ${missingMandatory.length} tài liệu: ${missingMandatory.map((m) => m.itemCode).join(', ')}.`,
      legalRef: 'Thông tư 30/2024/TT-BTC',
    });

    const latestInspection = record.fieldInspections[0];
    const photos = Array.isArray(latestInspection?.photosMetadataJson)
      ? (latestInspection.photosMetadataJson as Array<{ watermarkApplied?: boolean }>)
      : [];
    const watermarkedCount = photos.filter((p) => p.watermarkApplied).length;
    const minPhotos = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_field_survey_photos;
    checks.push({
      code: 'QA_FIELD_SURVEY_GPS',
      title: 'Biên bản khảo sát hiện trường GPS & Ảnh Watermark',
      passed: Boolean(latestInspection && latestInspection.guideSignatureKey && watermarkedCount >= minPhotos),
      detail: latestInspection
        ? `Đã có tọa độ GPS, ${watermarkedCount}/${minPhotos} ảnh Watermark và chữ ký người dẫn khảo sát (${latestInspection.guideFullName}).`
        : 'Chưa đồng bộ biên bản khảo sát hiện trường PWA.',
      legalRef: 'Thông tư 30/2024/TT-BTC',
    });

    const verifiedComps = record.comparableAssets.filter(
      (c) => c.evidenceVerified && Boolean(c.evidenceUrl || c.evidenceStorageKey),
    );
    const minComps = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.min_verified_comparables_tt31;
    checks.push({
      code: 'QA_COMPARABLES_TT31',
      title: 'Tối thiểu 03 Tài sản so sánh có bằng chứng nguồn tin',
      passed: verifiedComps.length >= minComps,
      detail: `Hiện có ${verifiedComps.length}/${minComps} TSSS đạt chuẩn chứng cứ kiểm chứng nguồn tin.`,
      legalRef: 'Thông tư 31/2024/TT-BTC',
    });

    const lockedSheet = record.calculationSheets.find((s) => s.isLocked);
    const sheetAlerts = Array.isArray(lockedSheet?.complianceAlertsJson)
      ? lockedSheet.complianceAlertsJson
      : [];
    const minJust = VNSG_LEGAL_THRESHOLDS.statutory_guardrails.override_justification_min_length;
    const justOk =
      sheetAlerts.length === 0 || (lockedSheet?.overrideJustification?.trim().length ?? 0) >= minJust;
    checks.push({
      code: 'QA_CALC_LOCKED_DECIMAL',
      title: 'Bảng tính No-Excel (Decimal) đã chốt & Giải trình ngưỡng',
      passed: Boolean(lockedSheet && justOk),
      detail: lockedSheet
        ? justOk
          ? `Bảng tính v${lockedSheet.versionNo} (${lockedSheet.methodCode}) đã chốt giá ${Number(lockedSheet.concludedTotalValueVnd).toLocaleString('vi-VN')} VNĐ.`
          : `Bảng tính có ${sheetAlerts.length} cảnh báo ngưỡng nhưng giải trình chưa đủ ${minJust} ký tự.`
        : 'Chưa chốt (Lock) bảng tính No-Excel.',
      legalRef: 'Thông tư 32 & 42/2024/TT-BTC',
    });

    const textToScan = `${record.valuationPurpose} ${lockedSheet?.overrideJustification ?? ''}`.toLowerCase();
    const obsoleteDetected = ['11/2012', '126/2015', '145/2016'].some((tok) => textToScan.includes(tok));
    checks.push({
      code: 'QA_NO_OBSOLETE_LAW',
      title: 'Rà soát trích dẫn văn bản hết hiệu lực',
      passed: !obsoleteDetected,
      detail: obsoleteDetected
        ? 'Phát hiện trích dẫn văn bản cũ đã hết hiệu lực (Luật 11/2012 / TT 126/2015). Cần cập nhật theo Luật Giá 16/2023.'
        : '100% viện dẫn tuân thủ Luật Giá 16/2023/QH15 & Hệ Thông tư 2024.',
      legalRef: 'Luật Giá 16/2023/QH15',
    });

    const passedCount = checks.filter((c) => c.passed).length;
    const scorePct = Math.round((passedCount / checks.length) * 100);
    const overallPassed = passedCount === checks.length;

    await this.prisma.vnsgApprovalLog.create({
      data: {
        tenantId,
        caseId: record.id,
        actorUserId,
        actorRole: 'AI_COMPLIANCE_AUDITOR',
        qaTier: 'TIER_1_AI_AUDIT',
        action: overallPassed ? 'PASSED' : 'FLAGGED',
        fromStage: record.currentStage,
        toStage: record.currentStage,
        findingsJson: checks.filter((c) => !c.passed) as unknown as object,
        comments: `Điểm tuân thủ tự động Tầng 1: ${scorePct}% (${passedCount}/${checks.length} tiêu chí đạt).`,
      },
    });

    return {
      caseId: record.id,
      caseCode: record.caseCode,
      scorePct,
      overallPassed,
      checks,
      auditedAtIso: new Date().toISOString(),
    };
  }

  public async submitQaTier2Decision(
    tenantId: string,
    caseId: string,
    actorUserId: string,
    actorRole: VnsgUserRole,
    input: {
      decision: 'APPROVE_TIER2' | 'RETURN_FOR_REVISION';
      returnToStage?: string;
      comments: string;
      findings: string[];
    },
  ) {
    const valuationCase = await this.prisma.vnsgValuationCase.findFirst({
      where: { id: caseId, tenantId },
    });
    if (!valuationCase) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'CASE_NOT_FOUND', 'Không tìm thấy hồ sơ.');
    }
    if (valuationCase.assignedAppraiserId && valuationCase.assignedAppraiserId === actorUserId) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'SOD_VIOLATION',
        'Vi phạm Tách biệt trách nhiệm (SoD): Người thực hiện hồ sơ không được tự duyệt QA Tầng 2.',
      );
    }

    if (input.decision === 'RETURN_FOR_REVISION') {
      const targetStage = (input.returnToStage ?? 'STAGE_5_CALCULATION_AUTODOC') as never;
      const returned = await this.stateMachine.transitionCaseStage({
        tenantId,
        caseId,
        targetStage,
        actorUserId,
        actorRole,
        notes: `${input.comments}${input.findings.length > 0 ? ` | Lỗi cần sửa: ${input.findings.join('; ')}` : ''}`,
      });
      await this.notifications?.dispatch({
        tenantId,
        targetRoles: ['APPRAISER_STAFF', 'CS_ADMIN', 'DIRECTOR'],
        targetUserIds: valuationCase.assignedAppraiserId ? [valuationCase.assignedAppraiserId] : undefined,
        excludeUserId: actorUserId,
        actorUserId,
        caseId,
        category: 'QA_RETURNED',
        severity: 'WARNING',
        title: `QA trả lại hồ sơ ${valuationCase.caseCode} cần chỉnh sửa`,
        message: input.comments,
        targetUrl: `/cases/${caseId}?tab=calc`,
      });
      return returned;
    }

    const log = await this.prisma.vnsgApprovalLog.create({
      data: {
        tenantId,
        caseId,
        actorUserId,
        actorRole,
        qaTier: 'TIER_2_QC_REVIEW',
        action: 'APPROVED',
        fromStage: valuationCase.currentStage,
        toStage: valuationCase.currentStage,
        findingsJson: input.findings as unknown as object,
        comments: input.comments,
      },
    });

    const audit = await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'QA_APPROVAL',
      entityId: log.id,
      action: 'QA_TIER2_APPROVED',
      actorUserId,
      payload: { caseId, actorRole, comments: input.comments },
    });

    await this.notifications?.dispatch({
      tenantId,
      targetRoles: ['LICENSED_APPRAISER', 'DIRECTOR', 'DEPUTY_DIRECTOR'],
      excludeUserId: actorUserId,
      actorUserId,
      caseId,
      category: 'QA_APPROVED',
      severity: 'SUCCESS',
      title: `QA Tầng 2 đã duyệt ${valuationCase.caseCode} — Chờ ký số Tầng 3`,
      message: `${valuationCase.assetName} sẵn sàng ký số phát hành Chứng thư QR.`,
      targetUrl: `/cases/${caseId}?tab=qa`,
    });

    return { approvalLog: log, auditRecordHash: audit.recordHash };
  }

  public async getCaseAuditChain(tenantId: string, caseId: string) {
    const [rows, users] = await Promise.all([
      this.prisma.vnsgAuditHashChain.findMany({
        where: {
          tenantId,
          OR: [{ entityId: caseId }, { payloadJson: { path: ['caseId'], equals: caseId } }],
        },
        orderBy: { sequenceNo: 'desc' },
      }),
      this.prisma.vnsgUser.findMany({
        where: { tenantId },
        select: { id: true, fullName: true, email: true, role: true },
      }),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));

    const mapped = rows
      .map((r) => {
        const actor = r.actorUserId ? userMap.get(r.actorUserId) : null;
        const payload = (r.payloadJson ?? {}) as Record<string, unknown>;
        const reason =
          (typeof payload.reason === 'string' && payload.reason) ||
          (typeof payload.comments === 'string' && payload.comments) ||
          (typeof payload.notes === 'string' && payload.notes) ||
          (typeof payload.verificationNote === 'string' && payload.verificationNote) ||
          (typeof payload.rejectionReason === 'string' && payload.rejectionReason) ||
          (typeof payload.waiverReason === 'string' && payload.waiverReason) ||
          (typeof payload.overrideJustification === 'string' && payload.overrideJustification) ||
          (typeof payload.revocationReason === 'string' && payload.revocationReason) ||
          null;
        return {
          tenantId: r.tenantId,
          sequenceNo: Number(r.sequenceNo),
          entityType: r.entityType,
          entityId: r.entityId,
          action: r.action,
          actorUserId: r.actorUserId,
          actorName: actor?.fullName ?? 'Hệ thống tự động',
          actorRole: actor?.role ?? 'SYSTEM',
          reason,
          payload,
          createdAtIso: r.createdAt.toISOString(),
          prevHash: r.prevHash,
          recordHash: r.recordHash,
        };
      })
      .filter((item) => item.actorRole !== 'ROOT_ADMIN' && item.actorRole !== 'SUPER_ADMIN');

    return {
      caseId,
      totalRecords: mapped.length,
      records: mapped,
    };
  }

  public async buildAutoDocReportPreview(tenantId: string, caseId: string) {
    const detail = await this.getCaseDetail(tenantId, caseId);
    const [tenant, branding] = await Promise.all([
      this.prisma.vnsgTenant.findUnique({ where: { id: tenantId } }),
      this.prisma.vnsgOrgBranding.findUnique({ where: { tenantId } }).catch(() => null),
    ]);
    const lockedSheet = detail.calculationSheets.find((s) => s.isLocked) ?? detail.calculationSheets[0] ?? null;
    const latestCert = detail.certificates[0] ?? null;

    return {
      generatedAtIso: new Date().toISOString(),
      standardRef: 'Thông tư 30/2024/TT-BTC • Luật Giá 16/2023/QH15',
      firm: {
        legalName: tenant?.legalName ?? 'Doanh nghiệp Thẩm định giá ĐỊNH GIÁ Tự Động Toàn Trình',
        taxCode: tenant?.taxCode ?? '',
        mofCertificateNo: tenant?.mofCertificateNo ?? '',
      },
      branding: branding
        ? {
            logoDataUrl: branding.logoDataUrl,
            logoPosition: branding.logoPosition,
            primaryColorHex: branding.primaryColorHex,
            accentColorHex: branding.accentColorHex,
            headerTitle: branding.headerTitle ?? tenant?.legalName ?? '',
            headerSubtitle: branding.headerSubtitle ?? '',
            headerAddressLine: branding.headerAddressLine ?? '',
            footerLeftText: branding.footerLeftText ?? '',
            footerRightText: branding.footerRightText ?? '',
            watermarkText: branding.watermarkText ?? '',
            certificateSampleFileName: branding.certificateSampleFileName ?? null,
          }
        : null,
      caseInfo: {
        caseCode: detail.caseCode,
        assetClass: detail.assetClass,
        assetName: detail.assetName,
        addressFull: detail.assetProfile?.addressFull ?? '',
        valuationPurpose: detail.valuationPurpose,
        valuationDate: detail.valuationDate.toISOString(),
        clientName: detail.clientName,
        currentStage: detail.currentStage,
      },
      checklistSummary: detail.checklistItems.map((i) => ({
        itemCode: i.itemCode,
        itemName: i.itemName,
        status: i.status,
        isMandatory: i.isMandatory,
      })),
      fieldInspection: detail.fieldInspections[0]
        ? {
            latitude: detail.fieldInspections[0].latitude.toString(),
            longitude: detail.fieldInspections[0].longitude.toString(),
            gpsAccuracyMeters: detail.fieldInspections[0].gpsAccuracyMeters.toString(),
            guideFullName: detail.fieldInspections[0].guideFullName,
            inspectedAt: detail.fieldInspections[0].inspectedAt.toISOString(),
            fieldNotes: detail.fieldInspections[0].fieldNotes,
          }
        : null,
      comparables: detail.comparableAssets.map((c) => ({
        title: c.title,
        addressText: c.addressText,
        transactionPriceVnd: c.transactionPriceVnd.toString(),
        areaOrUnit: c.areaOrUnit.toString(),
        unitPriceVnd: c.unitPriceVnd.toString(),
        sourceType: c.sourceType,
        evidenceVerified: c.evidenceVerified,
      })),
      calculation: lockedSheet
        ? {
            versionNo: lockedSheet.versionNo,
            methodCode: lockedSheet.methodCode,
            isLocked: lockedSheet.isLocked,
            concludedUnitPriceVnd: lockedSheet.concludedUnitPriceVnd?.toString() ?? null,
            concludedTotalValueVnd: lockedSheet.concludedTotalValueVnd.toString(),
            overrideJustification: lockedSheet.overrideJustification,
            outputResult: lockedSheet.outputResultJson,
          }
        : null,
      certificate: latestCert
        ? {
            certificateNumber: latestCert.certificateNumber,
            verificationCode: latestCert.verificationCode,
            issuedAt: latestCert.issuedAt.toISOString(),
            validUntil: latestCert.validUntil.toISOString(),
            wormRetentionUntil: latestCert.wormRetentionUntil.toISOString(),
            status: latestCert.status,
            pdfSha256: latestCert.pdfSha256,
          }
        : null,
    };
  }

  /**
   * Nhật ký kiểm toán từng bộ hồ sơ riêng biệt của Tổ chức (Req 2e) — cô lập tuyệt đối theo tenantId
   * và không hiển thị tài khoản quản trị hệ thống cấp cao.
   */
  public async listOrganizationCaseLogs(
    tenantId: string,
    query: {
      caseId?: string;
      search?: string;
      fromDate?: string;
      toDate?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = [5, 10, 20, 50].includes(Number(query.pageSize)) ? Number(query.pageSize) : 10;
    const fromBound =
      query.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(query.fromDate)
        ? new Date(`${query.fromDate}T00:00:00.000Z`)
        : undefined;
    const toBound =
      query.toDate && /^\d{4}-\d{2}-\d{2}$/.test(query.toDate)
        ? new Date(`${query.toDate}T23:59:59.999Z`)
        : undefined;

    const [cases, users, rawLogs] = await Promise.all([
      this.prisma.vnsgValuationCase.findMany({
        where: { tenantId },
        select: { id: true, caseCode: true, assetName: true, assetClass: true, currentStage: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vnsgUser.findMany({
        where: { tenantId },
        select: { id: true, fullName: true, email: true, role: true },
      }),
      this.prisma.vnsgAuditHashChain.findMany({
        where: {
          tenantId,
          entityType: {
            in: [
              'VALUATION_CASE',
              'CHECKLIST_ITEM',
              'FIELD_INSPECTION',
              'COMPARABLE_ASSET',
              'CALCULATION_SHEET',
              'APPROVAL_LOG',
              'QA_APPROVAL',
              'CERTIFICATE',
            ],
          },
          ...(fromBound || toBound
            ? {
                createdAt: {
                  ...(fromBound ? { gte: fromBound } : {}),
                  ...(toBound ? { lte: toBound } : {}),
                },
              }
            : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { sequenceNo: 'desc' }],
        take: 500,
      }),
    ]);

    const caseMap = new Map(cases.map((c) => [c.id, c]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const searchLower = (query.search ?? '').trim().toLowerCase();
    const filterCaseId = query.caseId && query.caseId !== 'ALL' ? query.caseId : undefined;

    const mapped = rawLogs
      .map((r) => {
        const payload = (r.payloadJson ?? {}) as Record<string, unknown>;
        const resolvedCaseId =
          r.entityType === 'VALUATION_CASE'
            ? r.entityId
            : typeof payload.caseId === 'string'
              ? payload.caseId
              : null;
        const linkedCase = resolvedCaseId ? caseMap.get(resolvedCaseId) : null;
        const actor = r.actorUserId ? userMap.get(r.actorUserId) : null;
        const reason =
          (typeof payload.reason === 'string' && payload.reason) ||
          (typeof payload.comments === 'string' && payload.comments) ||
          (typeof payload.notes === 'string' && payload.notes) ||
          (typeof payload.verificationNote === 'string' && payload.verificationNote) ||
          (typeof payload.rejectionReason === 'string' && payload.rejectionReason) ||
          (typeof payload.waiverReason === 'string' && payload.waiverReason) ||
          (typeof payload.overrideJustification === 'string' && payload.overrideJustification) ||
          (typeof payload.revocationReason === 'string' && payload.revocationReason) ||
          null;

        return {
          id: r.id,
          sequenceNo: Number(r.sequenceNo),
          caseId: resolvedCaseId,
          caseCode: linkedCase?.caseCode ?? 'Hồ sơ chung',
          assetName: linkedCase?.assetName ?? '—',
          entityType: r.entityType,
          entityId: r.entityId,
          action: r.action,
          reason,
          actorName: actor?.fullName ?? 'Hệ thống tự động',
          actorEmail: actor?.email ?? '',
          actorRole: actor?.role ?? 'SYSTEM',
          payloadJson: payload,
          recordHash: r.recordHash,
          createdAt: r.createdAt.toISOString(),
        };
      })
      .filter((item) => {
        if (item.actorRole === 'ROOT_ADMIN' || item.actorRole === 'SUPER_ADMIN') return false;
        if (filterCaseId && item.caseId !== filterCaseId) return false;
        if (!searchLower) return true;
        const blob = `${item.caseCode} ${item.assetName} ${item.action} ${item.actorName} ${item.reason ?? ''} ${JSON.stringify(item.payloadJson)}`.toLowerCase();
        return blob.includes(searchLower);
      });

    const total = mapped.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      items: mapped.slice(start, start + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
      availableCases: cases.map((c) => ({
        id: c.id,
        caseCode: c.caseCode,
        assetName: c.assetName,
        currentStage: c.currentStage,
      })),
    };
  }
}
