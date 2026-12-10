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
  'DEPUTY_DIRECTOR',
  'DIRECTOR',
  'SUPER_ADMIN',
  'ROOT_ADMIN',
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

export const VnsgAssetGroupCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_]{2,48}$/, 'Mã nhóm tài sản chỉ gồm chữ IN HOA, số và dấu gạch dưới (2–48 ký tự).');

export const CreateValuationCaseSchema = z.object({
  assetClass: VnsgAssetGroupCodeSchema,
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
  verificationNote: z.string().max(1000).optional(),
  rejectionReason: z.string().min(5).max(1000).optional(),
  waiverReason: z.string().min(15).max(1000).optional(),
  mfaTotpCode: z.string().regex(/^\d{6}$/).optional(),
});
export type UpdateChecklistItemDto = z.infer<typeof UpdateChecklistItemSchema>;

export const FieldInspectionPhotoSchema = z.object({
  angleCode: z.string().min(2).max(64),
  customName: z.string().trim().max(150).optional(),
  addressText: z.string().trim().max(400).optional(),
  headingDeg: z.number().min(0).max(360).optional(),
  headingLabel: z.string().trim().max(48).optional(),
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
  assetClass: VnsgAssetGroupCodeSchema,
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
// 3B. AUTHENTICATION, GMAIL REGISTRATION & OTP RESET SCHEMAS
// ============================================================================

export const VnsgSelfRegisterRoleEnum = z.enum([
  'DIRECTOR',
  'DEPUTY_DIRECTOR',
]);
export type VnsgSelfRegisterRole = z.infer<typeof VnsgSelfRegisterRoleEnum>;

export const VnsgOrgStaffCreatableRoleEnum = z.enum([
  'DEPUTY_DIRECTOR',
  'LICENSED_APPRAISER',
  'QC_MANAGER',
  'APPRAISER_STAFF',
  'CS_ADMIN',
  'CLIENT_BANK',
]);
export type VnsgOrgStaffCreatableRole = z.infer<typeof VnsgOrgStaffCreatableRoleEnum>;

export const VNSG_TENANT_CODE_REGEX = /^(VNSG-DEFAULT|DG-[A-Z0-9]{4}-[A-Z0-9]{4})$/;
export const VNSG_TAX_CODE_REGEX = /^\d{10}(-\d{3})?$/;

export const TenantCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    VNSG_TENANT_CODE_REGEX,
    'Mã tổ chức không đúng cấu trúc chuẩn (VD: DG-XXXX-XXXX hoặc VNSG-DEFAULT).',
  );

export const TaxCodeSchema = z
  .string()
  .trim()
  .regex(
    VNSG_TAX_CODE_REGEX,
    'Mã số thuế doanh nghiệp phải gồm 10 chữ số (hoặc 10 số-3 số chi nhánh, VD: 0312345678).',
  );

export const GmailAddressSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Địa chỉ email không hợp lệ.')
  .refine(
    (email) => email.endsWith('@gmail.com') || email.endsWith('@googlemail.com'),
    'Hệ thống yêu cầu sử dụng địa chỉ Gmail (@gmail.com).',
  );

export const StrongPasswordSchema = z
  .string()
  .min(8, 'Mật khẩu tối thiểu 8 ký tự.')
  .max(128)
  .refine((v) => /[A-Z]/.test(v), 'Mật khẩu cần tối thiểu 01 chữ in hoa.')
  .refine((v) => /[a-z]/.test(v), 'Mật khẩu cần tối thiểu 01 chữ thường.')
  .refine((v) => /\d/.test(v), 'Mật khẩu cần tối thiểu 01 chữ số.');

export const RegisterGmailSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(200),
  email: GmailAddressSchema,
  password: StrongPasswordSchema,
  role: VnsgSelfRegisterRoleEnum,
  taxCode: TaxCodeSchema,
  companyName: z.string().trim().min(2, 'Vui lòng bấm Kiểm tra Mã số thuế để tải Tên Doanh nghiệp.').max(255),
  taxVerificationToken: z.string().min(20, 'Vui lòng bấm nút Kiểm tra Mã số thuế trước khi đăng ký.'),
  captchaToken: z.string().min(10).optional(),
  captchaAnswer: z.string().trim().min(4).max(12).optional(),
});
export type RegisterGmailDto = z.infer<typeof RegisterGmailSchema>;

export const LoginAuthSchema = z.object({
  tenantCode: TenantCodeSchema.optional(),
  email: z.string().trim().toLowerCase().email('Địa chỉ email không hợp lệ.'),
  password: z.string().min(8).max(128),
  rememberMe: z.boolean().default(false),
  mfaTotpCode: z.string().regex(/^\d{6}$/).optional(),
  captchaToken: z.string().min(10).optional(),
  captchaAnswer: z.string().trim().min(4).max(12).optional(),
});
export type LoginAuthDto = z.infer<typeof LoginAuthSchema>;

export const UpdateMyProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên tối thiểu 2 ký tự.').max(200),
});
export type UpdateMyProfileDto = z.infer<typeof UpdateMyProfileSchema>;

export const ChangeMyPasswordSchema = z.object({
  currentPassword: z.string().min(8, 'Vui lòng nhập mật khẩu hiện tại.').max(128),
  newPassword: StrongPasswordSchema,
});
export type ChangeMyPasswordDto = z.infer<typeof ChangeMyPasswordSchema>;

export const ForgotPasswordOtpSchema = z.object({
  email: GmailAddressSchema,
  captchaToken: z.string().min(10).optional(),
  captchaAnswer: z.string().trim().min(4).max(12).optional(),
});
export type ForgotPasswordOtpDto = z.infer<typeof ForgotPasswordOtpSchema>;

export const VerifyOtpSchema = z.object({
  email: GmailAddressSchema,
  otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP bắt buộc gồm đúng 6 chữ số.'),
  purpose: z.enum(['RESET_PASSWORD', 'REGISTER']).default('RESET_PASSWORD'),
});
export type VerifyOtpDto = z.infer<typeof VerifyOtpSchema>;

export const ResetPasswordWithOtpSchema = z.object({
  email: GmailAddressSchema,
  otpCode: z.string().regex(/^\d{6}$/, 'Mã OTP bắt buộc gồm đúng 6 chữ số.'),
  newPassword: StrongPasswordSchema,
  captchaToken: z.string().min(10).optional(),
  captchaAnswer: z.string().trim().min(4).max(12).optional(),
});
export type ResetPasswordWithOtpDto = z.infer<typeof ResetPasswordWithOtpSchema>;

export const AdminCreateUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(200),
  email: GmailAddressSchema,
  password: StrongPasswordSchema,
  role: VnsgUserRoleEnum,
});
export type AdminCreateUserDto = z.infer<typeof AdminCreateUserSchema>;

export const AdminUpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(200).optional(),
    role: VnsgUserRoleEnum.optional(),
    isActive: z.boolean().optional(),
    newPassword: StrongPasswordSchema.optional(),
  })
  .refine(
    (v) =>
      v.fullName !== undefined ||
      v.role !== undefined ||
      v.isActive !== undefined ||
      v.newPassword !== undefined,
    'Cần cung cấp ít nhất một thông tin cần cập nhật.',
  );
export type AdminUpdateUserDto = z.infer<typeof AdminUpdateUserSchema>;

// ============================================================================
// 3C. CORE VALUATION ENGINE, QA 3-TIER & LICENSE / CONFLICT SCHEMAS
// ============================================================================

export const ValuationMethodCodeEnum = z.enum([
  'COMPARISON_RE_TT42',
  'COST_REPLACEMENT_TT32',
  'DCF_NAV_ENTERPRISE_TT36',
  'ROYALTY_INTANGIBLE_TT37',
]);
export type ValuationMethodCode = z.infer<typeof ValuationMethodCodeEnum>;

export const EvaluateCalculationSchema = z.object({
  caseId: z.string().uuid(),
  methodCode: ValuationMethodCodeEnum,
  subjectAreaOrUnit: z.number().positive().default(1),
  comparisonRows: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(2),
        rawUnitPriceVnd: z.number().positive(),
        locationAdjPct: z.number().min(-80).max(80).default(0),
        timeAdjPct: z.number().min(-80).max(80).default(0),
        legalAdjPct: z.number().min(-80).max(80).default(0),
        physicalAdjPct: z.number().min(-80).max(80).default(0),
        weight: z.number().positive().default(1),
      }),
    )
    .optional(),
  costInput: z
    .object({
      replacementCostNewVnd: z.number().positive(),
      physicalDepreciationPct: z.number().min(0).max(100),
      functionalObsolescencePct: z.number().min(0).max(100).default(0),
      economicObsolescencePct: z.number().min(0).max(100).default(0),
      landValueVnd: z.number().min(0).default(0),
    })
    .optional(),
  dcfInput: z
    .object({
      projectedFcffVnd: z.array(z.number()).min(3).max(10),
      waccPct: z.number().min(1).max(40),
      terminalGrowthPct: z.number().min(0).max(10),
      cashAndEquivalentsVnd: z.number().min(0).default(0),
      totalInterestBearingDebtVnd: z.number().min(0).default(0),
      ownershipSharePct: z.number().min(0.01).max(100).default(100),
    })
    .optional(),
  royaltyInput: z
    .object({
      projectedRevenueVnd: z.array(z.number().nonnegative()).min(3).max(10),
      royaltyRatePct: z.number().min(0.1).max(30),
      corporateTaxRatePct: z.number().min(0).max(50).default(20),
      discountRatePct: z.number().min(1).max(40),
    })
    .optional(),
  overrideJustification: z.string().max(2000).optional(),
});
export type EvaluateCalculationDto = z.infer<typeof EvaluateCalculationSchema>;

export const LockCalculationSchema = z.object({
  overrideJustification: z.string().max(2000).optional(),
});
export type LockCalculationDto = z.infer<typeof LockCalculationSchema>;

export const QaDecisionSchema = z.object({
  decision: z.enum(['APPROVE_TIER2', 'RETURN_FOR_REVISION']),
  returnToStage: VnsgCaseStageEnum.optional(),
  comments: z.string().min(5).max(2000),
  findings: z.array(z.string().min(2).max(500)).default([]),
});
export type QaDecisionDto = z.infer<typeof QaDecisionSchema>;

export const CreateAppraiserLicenseSchema = z.object({
  licenseNumber: z.string().trim().min(4).max(64),
  mofRegistrationYear: z.number().int().min(2020).max(2035),
  issuedDateIso: z.string().datetime(),
  validFromIso: z.string().datetime(),
  validToIso: z.string().datetime(),
});
export type CreateAppraiserLicenseDto = z.infer<typeof CreateAppraiserLicenseSchema>;

export const CreateConflictEntitySchema = z.object({
  entityName: z.string().trim().min(2).max(255),
  identifierType: z.enum(['CCCD', 'MST', 'PASSPORT']),
  identifierValue: z.string().trim().min(6).max(32),
  conflictCategory: z.string().trim().min(2).max(64),
  legalReason: z.string().trim().min(10).max(1000),
});
export type CreateConflictEntityDto = z.infer<typeof CreateConflictEntitySchema>;

export const RevokeCertificateSchema = z.object({
  revocationReason: z.string().trim().min(15).max(1000),
});
export type RevokeCertificateDto = z.infer<typeof RevokeCertificateSchema>;

export const VnsgModuleCategoryEnum = z.enum([
  'CORE_VALUATION',
  'GOVERNANCE',
  'PUBLIC_PORTAL',
  'SECURITY',
  'INTEGRATION',
]);
export type VnsgModuleCategory = z.infer<typeof VnsgModuleCategoryEnum>;

export const CreateSystemModuleSchema = z.object({
  moduleCode: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[A-Z0-9_-]+$/, 'Mã phân hệ chỉ gồm chữ in hoa, số, gạch dưới hoặc gạch ngang.'),
  moduleName: z.string().trim().min(2).max(200),
  category: VnsgModuleCategoryEnum.default('CORE_VALUATION'),
  routePath: z.string().trim().min(1).max(200),
  description: z.string().trim().min(5).max(1000),
  isEnabled: z.boolean().default(true),
  isCore: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(999).default(50),
});
export type CreateSystemModuleDto = z.infer<typeof CreateSystemModuleSchema>;

export const UpdateSystemModuleSchema = z
  .object({
    moduleName: z.string().trim().min(2).max(200).optional(),
    category: VnsgModuleCategoryEnum.optional(),
    routePath: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().min(5).max(1000).optional(),
    isEnabled: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
  })
  .refine(
    (v) =>
      v.moduleName !== undefined ||
      v.category !== undefined ||
      v.routePath !== undefined ||
      v.description !== undefined ||
      v.isEnabled !== undefined ||
      v.sortOrder !== undefined,
    'Cần cung cấp ít nhất một thông tin cần cập nhật cho phân hệ.',
  );
export type UpdateSystemModuleDto = z.infer<typeof UpdateSystemModuleSchema>;

export const CreateManualAuditLogSchema = z.object({
  targetTenantId: z.string().uuid().optional(),
  logScope: z.enum(['USER', 'ORGANIZATION', 'SYSTEM']).default('SYSTEM'),
  entityType: z.string().trim().min(2).max(64),
  entityId: z.string().trim().min(1).max(128).default('SYSTEM'),
  action: z.string().trim().min(2).max(64),
  summary: z.string().trim().min(5).max(1000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type CreateManualAuditLogDto = z.infer<typeof CreateManualAuditLogSchema>;

export const UpdateOrganizationStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});
export type UpdateOrganizationStatusDto = z.infer<typeof UpdateOrganizationStatusSchema>;

// ============================================================================
// 3E. DOCUMENT OCR VALIDATION, ORG TEMPLATES, BRANDING & ASSET GROUPS SCHEMAS
// ============================================================================

export const UploadChecklistDocumentSchema = z.object({
  fileName: z.string().trim().min(3).max(255),
  mimeType: z.string().trim().min(3).max(120),
  fileSizeBytes: z.number().int().min(16).max(10 * 1024 * 1024),
  contentBase64: z.string().min(16),
  extractedTextHint: z.string().max(30000).optional(),
});
export type UploadChecklistDocumentDto = z.infer<typeof UploadChecklistDocumentSchema>;

export const TEMPLATE_USAGE_PURPOSES = [
  'THE_CHAP_NGAN_HANG',
  'MUA_BAN_CHUYEN_NHUONG',
  'GOP_VON_CO_PHAN_HOA',
  'BAO_CAO_TAI_CHINH_THUE',
  'XU_LY_NO_DAU_GIA',
  'TO_TUNG_BOI_THUONG',
] as const;

export const CreateOrgTemplateSchema = z.object({
  templateCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,64}$/, 'Mã mẫu biểu chỉ gồm chữ IN HOA, số, dấu gạch dưới hoặc gạch nối.'),
  templateName: z.string().trim().min(2, 'Tên mẫu biểu tối thiểu 2 ký tự.').max(255),
  fileName: z.string().trim().min(3).max(255),
  mimeType: z.string().trim().min(3).max(120),
  fileSizeBytes: z.number().int().min(1).max(8 * 1024 * 1024),
  fileContentBase64: z.string().optional(),
  assetGroupCodes: z.array(VnsgAssetGroupCodeSchema).min(1, 'Chọn ít nhất 1 nhóm tài sản áp dụng.'),
  workflowStages: z.array(VnsgCaseStageEnum).min(1, 'Chọn ít nhất 1 bước quy trình phục vụ.'),
  usagePurposes: z.array(z.string().trim().min(2).max(100)).min(1, 'Chọn ít nhất 1 mục đích sử dụng.'),
  ocrMappingFields: z.array(z.string().trim().min(2).max(80)).default([]),
  notes: z.string().trim().max(1500).optional(),
});
export type CreateOrgTemplateDto = z.infer<typeof CreateOrgTemplateSchema>;

export const UpdateOrgTemplateSchema = z.object({
  templateName: z.string().trim().min(2).max(255).optional(),
  assetGroupCodes: z.array(VnsgAssetGroupCodeSchema).min(1).optional(),
  workflowStages: z.array(VnsgCaseStageEnum).min(1).optional(),
  usagePurposes: z.array(z.string().trim().min(2).max(100)).min(1).optional(),
  ocrMappingFields: z.array(z.string().trim().min(2).max(80)).optional(),
  notes: z.string().trim().max(1500).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateOrgTemplateDto = z.infer<typeof UpdateOrgTemplateSchema>;

export const UpsertOrgBrandingSchema = z.object({
  logoDataUrl: z.string().max(1_500_000).nullable().optional(),
  logoPosition: z.enum(['LEFT', 'CENTER', 'RIGHT']).default('LEFT'),
  primaryColorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1E3A8A'),
  accentColorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#B8821F'),
  headerTitle: z.string().trim().max(255).nullable().optional(),
  headerSubtitle: z.string().trim().max(255).nullable().optional(),
  headerAddressLine: z.string().trim().max(500).nullable().optional(),
  footerLeftText: z.string().trim().max(255).nullable().optional(),
  footerRightText: z.string().trim().max(255).nullable().optional(),
  watermarkText: z.string().trim().max(120).nullable().optional(),
  certificateSampleFileName: z.string().trim().max(255).nullable().optional(),
  certificateSampleMimeType: z.string().trim().max(120).nullable().optional(),
  learnedLayoutJson: z.record(z.string(), z.unknown()).optional(),
});
export type UpsertOrgBrandingDto = z.infer<typeof UpsertOrgBrandingSchema>;

export const AnalyzeCertificateSampleSchema = z.object({
  fileName: z.string().trim().min(3).max(255),
  mimeType: z.string().trim().min(3).max(120),
  contentBase64: z.string().min(16),
});
export type AnalyzeCertificateSampleDto = z.infer<typeof AnalyzeCertificateSampleSchema>;

export const CreateAssetGroupSchema = z.object({
  code: VnsgAssetGroupCodeSchema,
  shortCode: z.string().trim().toUpperCase().min(2).max(16),
  name: z.string().trim().min(2, 'Tên nhóm tài sản tối thiểu 2 ký tự.').max(200),
  legalRef: z.string().trim().min(2).max(120).default('Thông tư 30–42/2024/TT-BTC'),
  description: z.string().trim().min(5, 'Mô tả nhóm tài sản tối thiểu 5 ký tự.').max(1500),
  defaultValuationMethod: ValuationMethodCodeEnum.default('COMPARISON_RE_TT42'),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2F6FED'),
  sortOrder: z.number().int().min(0).max(999).default(100),
});
export type CreateAssetGroupDto = z.infer<typeof CreateAssetGroupSchema>;

export const UpdateAssetGroupSchema = z.object({
  shortCode: z.string().trim().toUpperCase().min(2).max(16).optional(),
  name: z.string().trim().min(2).max(200).optional(),
  legalRef: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(5).max(1500).optional(),
  defaultValuationMethod: ValuationMethodCodeEnum.optional(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});
export type UpdateAssetGroupDto = z.infer<typeof UpdateAssetGroupSchema>;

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
