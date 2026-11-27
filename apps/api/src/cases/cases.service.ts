import { HttpStatus, Injectable } from '@nestjs/common';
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
import { StateMachineService } from './state-machine.service';

@Injectable()
export class CasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    private readonly stateMachine: StateMachineService,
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

    const checklistTemplate = getChecklistTemplateForAsset(dto.assetClass as VnsgAssetClass);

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
          create: checklistTemplate.items.map((item) => ({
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

    return created;
  }

  public async transition(
    tenantId: string,
    caseId: string,
    actorUserId: string,
    actorRole: VnsgUserRole,
    payload: { targetStage: string; notes?: string; overrideJustification?: string },
  ) {
    return this.stateMachine.transitionCaseStage({
      tenantId,
      caseId,
      targetStage: payload.targetStage as never,
      actorUserId,
      actorRole,
      notes: payload.notes,
      overrideJustification: payload.overrideJustification,
    });
  }
}
