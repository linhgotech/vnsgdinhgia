import { z } from 'zod';

// ============================================================================
// 1. CANONICAL ENUMS (SSOT FOR FRONTEND, BACKEND & AI WORKER)
// ============================================================================

export const VnsgCaseStageEnum = z.enum([
  'STAGE_1_INTAKE_CONTRACT',
  'STAGE_2_CHECKLIST_OCR',
  'STAGE_3_FIELD_SURVEY',
  'STAGE_4_MARKET_COMPDB',
  'STAGE_5_CALCULATION_AUTODOC',
  'STAGE_6_QA_SIGNING',
  'STAGE_7_ARCHIVE_FLYWHEEL',
]);
export type VnsgCaseStage = z.infer<typeof VnsgCaseStageEnum>;

export const VNSG_STAGE_ORDER: readonly VnsgCaseStage[] = [
  'STAGE_1_INTAKE_CONTRACT',
  'STAGE_2_CHECKLIST_OCR',
  'STAGE_3_FIELD_SURVEY',
  'STAGE_4_MARKET_COMPDB',
  'STAGE_5_CALCULATION_AUTODOC',
  'STAGE_6_QA_SIGNING',
  'STAGE_7_ARCHIVE_FLYWHEEL',
] as const;

export const VnsgAssetClassEnum = z.enum([
  'REAL_ESTATE',
  'MACHINERY',
  'VEHICLE',
  'ENTERPRISE',
  'INTANGIBLE',
]);
export type VnsgAssetClass = z.infer<typeof VnsgAssetClassEnum>;

export const VnsgUserRoleEnum = z.enum([
  'CLIENT_BANK',
  'CS_ADMIN',
  'APPRAISER_STAFF',
  'QC_MANAGER',
  'LICENSED_APPRAISER',
  'DIRECTOR',
  'SUPER_ADMIN',
]);
export type VnsgUserRole = z.infer<typeof VnsgUserRoleEnum>;

export const VnsgChecklistStatusEnum = z.enum([
  'PENDING',
  'SUBMITTED',
  'VERIFIED',
  'REJECTED',
  'WAIVED_BY_DIRECTOR',
]);
export type VnsgChecklistStatus = z.infer<typeof VnsgChecklistStatusEnum>;

export const VnsgLicenseStatusEnum = z.enum(['ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED']);
export type VnsgLicenseStatus = z.infer<typeof VnsgLicenseStatusEnum>;

export const VnsgCertificateStatusEnum = z.enum(['DRAFT', 'ISSUED', 'EXPIRED', 'REVOKED']);
export type VnsgCertificateStatus = z.infer<typeof VnsgCertificateStatusEnum>;

export const VnsgSlaStateEnum = z.enum(['ON_TRACK', 'WARNING', 'BREACHED']);
export type VnsgSlaState = z.infer<typeof VnsgSlaStateEnum>;

export const VnsgLeadSegmentEnum = z.enum([
  'APPRAISAL_FIRM',
  'BANK',
  'ASSET_OWNER',
  'PUBLIC_VERIFIER',
]);
export type VnsgLeadSegment = z.infer<typeof VnsgLeadSegmentEnum>;

export const VnsgLeadTierEnum = z.enum(['HOT', 'WARM', 'COLD']);
export type VnsgLeadTier = z.infer<typeof VnsgLeadTierEnum>;

export const VnsgSecuritySeverityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type VnsgSecuritySeverity = z.infer<typeof VnsgSecuritySeverityEnum>;

// ============================================================================
// 2. UNIFIED API ENVELOPE & PAGINATION CONTRACTS
// ============================================================================

export interface VnsgApiErrorDetail {
  code: string;
  message: string;
  legalRef?: string;
  details?: Record<string, unknown>;
}

export interface VnsgApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: VnsgApiErrorDetail | null;
  meta: {
    requestId: string;
    timestamp: string;
    pagination?: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

// ============================================================================
// 3. DOMAIN DTO SCHEMAS (ZOD STRICT VALIDATION)
// ============================================================================

export const RelatedPartySchema = z.object({
  fullName: z.string().min(2).max(200),
  identifierType: z.enum(['CCCD', 'MST', 'PASSPORT']),
  identifierValue: z.string().min(6).max(32),
  relationRole: z.enum(['CLIENT', 'OWNER', 'CO_OWNER', 'LEGAL_REP', 'GUARANTOR']),
});
export type RelatedPartyDto = z.infer<typeof RelatedPartySchema>;

export const CreateValuationCaseSchema = z.object({
  assetClass: VnsgAssetClassEnum,
  assetName: z.string().min(3).max(255),
  valuationPurpose: z.string().min(3).max(200),
  valuationDate: z.string().datetime(),
  addressText: z.string().min(3).max(500).optional(),
  clientName: z.string().min(2).max(200),
  clientTaxOrId: z.string().min(6).max(32),
  relatedParties: z.array(RelatedPartySchema).min(1),
  assignedAppraiserId: z.string().uuid().optional(),
});
export type CreateValuationCaseDto = z.infer<typeof CreateValuationCaseSchema>;

export const TransitionStageSchema = z.object({
  targetStage: VnsgCaseStageEnum,
  notes: z.string().max(1000).optional(),
  overrideJustification: z.string().min(50).max(2000).optional(),
  mfaTotpCode: z.string().regex(/^\d{6}$/).optional(),
});
export type TransitionStageDto = z.infer<typeof TransitionStageSchema>;

export const UpdateChecklistItemSchema = z.object({
  status: VnsgChecklistStatusEnum,
  fileStorageKey: z.string().max(500).optional(),
  ocrExtractedJson: z.record(z.string(), z.unknown()).optional(),
  ocrConfidenceScore: z.number().min(0).max(1).optional(),
  rejectionReason: z.string().min(5).max(1000).optional(),
  waiverReason: z.string().min(15).max(1000).optional(),
  mfaTotpCode: z.string().regex(/^\d{6}$/).optional(),
});
export type UpdateChecklistItemDto = z.infer<typeof UpdateChecklistItemSchema>;

export const FieldInspectionPhotoSchema = z.object({
  angleCode: z.string().min(2).max(64),
  storageKey: z.string().min(3).max(500),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  capturedAtIso: z.string().datetime(),
  watermarkApplied: z.boolean(),
});

export const SubmitFieldInspectionSchema = z.object({
  caseId: z.string().uuid(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  gpsAccuracyMeters: z.number().min(0).max(5000),
  inspectedAtIso: z.string().datetime(),
  guideFullName: z.string().min(2).max(200),
  guideSignatureDataUrl: z.string().startsWith('data:image/'),
  photos: z.array(FieldInspectionPhotoSchema).min(1),
  fieldNotes: z.string().max(3000).optional(),
  idempotencyKey: z.string().min(8).max(128),
});
export type SubmitFieldInspectionDto = z.infer<typeof SubmitFieldInspectionSchema>;

export const CreateComparableAssetSchema = z.object({
  caseId: z.string().uuid(),
  assetClass: VnsgAssetClassEnum,
  title: z.string().min(3).max(255),
  addressText: z.string().min(3).max(500),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  transactionPriceVnd: z.string().regex(/^\d+(\.\d{1,4})?$/),
  areaOrUnit: z.string().regex(/^\d+(\.\d{1,4})?$/),
  sourceType: z.enum(['DIRECT_SURVEY', 'LISTING_PORTAL', 'NOTARY_RECORD', 'AUCTION']),
  evidenceUrl: z.string().url().optional(),
  evidenceStorageKey: z.string().min(3).max(500).optional(),
  evidenceSurveyNote: z.string().min(10).max(2000),
  contactVerifiedAt: z.string().datetime(),
  adjustments: z
    .array(
      z.object({
        factorCode: z.string().min(2).max(64),
        factorLabel: z.string().min(2).max(120),
        adjustmentPercent: z.string().regex(/^-?\d+(\.\d{1,4})?$/),
      }),
    )
    .default([]),
});
export type CreateComparableAssetDto = z.infer<typeof CreateComparableAssetSchema>;

export const IssueCertificateSchema = z.object({
  caseId: z.string().uuid(),
  validUntilIso: z.string().datetime(),
  appraiserLicenseId: z.string().uuid(),
  directorMfaTotp: z.string().regex(/^\d{6}$/),
  digitalSignatureHash: z.string().min(32).max(512),
  publicDisplayMasked: z.boolean().default(true),
});
export type IssueCertificateDto = z.infer<typeof IssueCertificateSchema>;

export const CreatePublicLeadSchema = z.object({
  leadSegment: VnsgLeadSegmentEnum,
  fullName: z.string().min(2).max(150),
  phoneZalo: z.string().regex(/^(0|\+84)\d{8,11}$/),
  email: z.string().email(),
  companyName: z.string().max(200).optional(),
  taxCode: z.string().max(20).optional(),
  roleTitle: z.string().max(120).optional(),
  monthlyCaseVolume: z.number().int().min(0).max(100000).optional(),
  licensedAppraiserCount: z.number().int().min(0).max(5000).optional(),
  bankIntegrationNeeded: z.boolean().optional(),
  requestedDemoOrEnterprise: z.boolean().optional(),
  sourceUrl: z.string().max(500).optional(),
  utmCampaign: z.string().max(120).optional(),
  notes: z.string().max(2000).optional(),
});
export type CreatePublicLeadDto = z.infer<typeof CreatePublicLeadSchema>;

export const PublicAiChatRequestSchema = z.object({
  sessionId: z.string().min(8).max(128),
  message: z.string().min(1).max(2000),
  pageContextUrl: z.string().max(500).optional(),
});
export type PublicAiChatRequestDto = z.infer<typeof PublicAiChatRequestSchema>;

// ============================================================================
// 4. STATE MACHINE HELPER & ALLOWED TRANSITIONS
// ============================================================================

export function isValidForwardStageTransition(
  current: VnsgCaseStage,
  target: VnsgCaseStage,
): boolean {
  const curIdx = VNSG_STAGE_ORDER.indexOf(current);
  const tgtIdx = VNSG_STAGE_ORDER.indexOf(target);
  return curIdx >= 0 && tgtIdx === curIdx + 1;
}

export function isValidReturnLoopTransition(
  current: VnsgCaseStage,
  target: VnsgCaseStage,
): boolean {
  const curIdx = VNSG_STAGE_ORDER.indexOf(current);
  const tgtIdx = VNSG_STAGE_ORDER.indexOf(target);
  return current === 'STAGE_6_QA_SIGNING' && tgtIdx >= 1 && tgtIdx < curIdx;
}
