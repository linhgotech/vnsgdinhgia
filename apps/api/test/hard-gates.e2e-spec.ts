import { getChecklistTemplateForAsset } from '@valuos/valuation-rules';
import { PrismaService } from '../src/common/prisma.service';
import { VnsgShieldService } from '../src/shield/shield.service';
import { AuthService } from '../src/auth/auth.service';
import { generateBase32Secret, generateTotpCode } from '../src/auth/totp.util';
import { StateMachineService } from '../src/cases/state-machine.service';
import { ChecklistsService } from '../src/checklists/checklists.service';
import { CertificatesService } from '../src/certificates/certificates.service';

describe('VALUOS-VN Legal Hard Gates & SoD Compliance (E2E Logic Suite)', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const caseId = '22222222-2222-4222-8222-222222222222';
  const staffUserId = '33333333-3333-4333-8333-333333333333';
  const directorUserId = '44444444-4444-4444-8444-444444444444';
  const licenseId = '55555555-5555-4555-8555-555555555555';

  let mfaSecret: string;
  let mockPrisma: Record<string, Record<string, jest.Mock>>;
  let shield: VnsgShieldService;
  let authService: AuthService;
  let stateMachine: StateMachineService;
  let checklistsService: ChecklistsService;
  let certificatesService: CertificatesService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    mfaSecret = generateBase32Secret();

    mockPrisma = {
      vnsgTenant: {
        update: jest.fn().mockResolvedValue({
          id: tenantId,
          code: 'VNSG',
          legalName: 'Công ty TĐG VALUOS',
          taxCode: '0312345678',
          mofCertificateNo: '123/TĐG-BTC',
          certificateSequence: 1,
        }),
      },
      vnsgUser: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      vnsgConflictEntity: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      vnsgValuationCase: {
        findFirst: jest.fn(),
        update: jest.fn().mockImplementation(async ({ data }) => ({ id: caseId, ...data })),
      },
      vnsgCaseChecklistItem: {
        findFirst: jest.fn(),
        update: jest.fn().mockImplementation(async ({ data }) => ({ id: 'item-1', ...data })),
      },
      vnsgAssetProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      vnsgAppraiserLicense: {
        findFirst: jest.fn(),
      },
      vnsgApprovalLog: {
        create: jest.fn().mockResolvedValue({ id: 'log-1' }),
      },
      vnsgCertificate: {
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'cert-1', ...data })),
        findUnique: jest.fn(),
      },
      vnsgAuditHashChain: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      vnsgSecurityEvent: {
        create: jest.fn().mockResolvedValue({ id: 'sec-1' }),
      },
      vnsgSecurityRule: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const prismaTyped = mockPrisma as unknown as PrismaService;
    shield = new VnsgShieldService(prismaTyped);
    authService = new AuthService(prismaTyped, shield);
    stateMachine = new StateMachineService(prismaTyped, shield);
    checklistsService = new ChecklistsService(prismaTyped, authService, shield);
    certificatesService = new CertificatesService(prismaTyped, authService, shield);

    const encryptedSecret = shield.crypto.encryptField(mfaSecret, tenantId, 'user:mfa_secret');
    mockPrisma.vnsgUser.findFirst.mockResolvedValue({
      id: directorUserId,
      tenantId,
      isActive: true,
      mfaSecretEncrypted: encryptedSecret,
    });
  });

  test('TC-003: Đủ 5 bộ Dynamic Checklist chuẩn 2024 cho 5 nhóm tài sản', () => {
    for (const cls of ['REAL_ESTATE', 'MACHINERY', 'VEHICLE', 'ENTERPRISE', 'INTANGIBLE'] as const) {
      const tpl = getChecklistTemplateForAsset(cls);
      expect(tpl.items.length).toBeGreaterThanOrEqual(4);
      expect(tpl.items.some((i) => i.is_mandatory)).toBe(true);
    }
  });

  test('TC-002: Chặn cứng khởi tạo hồ sơ khi phát hiện xung đột lợi ích (Luật Giá 16/2023)', async () => {
    const conflictHash = shield.crypto.deterministicLookupHash('0309998888', tenantId);
    mockPrisma.vnsgConflictEntity.findMany.mockResolvedValue([
      { id: 'conf-1', tenantId, identifierHash: conflictHash, isActive: true },
    ]);

    await expect(
      stateMachine.assertNoConflictOfInterest(
        tenantId,
        [
          {
            fullName: 'Công ty Cổ đông Liên quan',
            identifierType: 'MST',
            identifierValue: '0309998888',
            relationRole: 'OWNER',
          },
        ],
        staffUserId,
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { error: { code: 'CONFLICT_OF_INTEREST_BLOCKED' } },
    });
    expect(mockPrisma.vnsgSecurityEvent.create).toHaveBeenCalled();
  });

  test('TC-004: Chặn chuyển Stage 2 -> Stage 3 khi còn tài liệu bắt buộc chưa VERIFIED', async () => {
    mockPrisma.vnsgValuationCase.findFirst.mockResolvedValue({
      id: caseId,
      tenantId,
      caseCode: 'VNSG-2026-0001',
      currentStage: 'STAGE_2_CHECKLIST_OCR',
      assignedAppraiserId: staffUserId,
      checklistItems: [
        { id: 'i1', itemCode: 'RE_MAND_01', itemName: 'Sổ đỏ', isMandatory: true, status: 'VERIFIED' },
        { id: 'i2', itemCode: 'RE_MAND_02', itemName: 'CCCD', isMandatory: true, status: 'SUBMITTED' },
      ],
      fieldInspections: [],
      comparableAssets: [],
      calculationSheets: [],
      certificates: [],
    });

    await expect(
      stateMachine.transitionCaseStage({
        tenantId,
        caseId,
        targetStage: 'STAGE_3_FIELD_SURVEY',
        actorUserId: staffUserId,
        actorRole: 'APPRAISER_STAFF',
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'CHECKLIST_HARD_GATE_BLOCKED' } },
    });
  });

  test('TC-005 & TC-006: Chặn Giám đốc miễn trừ Sổ đỏ nhưng cho phép miễn trừ tài liệu điều kiện có MFA', async () => {
    mockPrisma.vnsgCaseChecklistItem.findFirst.mockResolvedValue({
      id: 'item-1',
      tenantId,
      caseId,
      itemCode: 'RE_MAND_01',
      itemName: 'Sổ đỏ/Sổ hồng',
      isMandatory: true,
      allowDirectorWaiver: false,
      status: 'PENDING',
    });

    const validTotp = generateTotpCode(mfaSecret);
    await expect(
      checklistsService.updateChecklistItem(tenantId, 'item-1', directorUserId, 'DIRECTOR', {
        status: 'WAIVED_BY_DIRECTOR',
        waiverReason: 'Khách hàng đề nghị bổ sung sau nhưng không được miễn trừ pháp lý',
        mfaTotpCode: validTotp,
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'NON_WAIVABLE_STATUTORY_DOCUMENT' } },
    });

    mockPrisma.vnsgCaseChecklistItem.findFirst.mockResolvedValue({
      id: 'item-3',
      tenantId,
      caseId,
      itemCode: 'RE_MAND_03',
      itemName: 'Bản vẽ hiện trạng',
      isMandatory: true,
      allowDirectorWaiver: true,
      status: 'PENDING',
    });

    const waived = await checklistsService.updateChecklistItem(
      tenantId,
      'item-3',
      directorUserId,
      'DIRECTOR',
      {
        status: 'WAIVED_BY_DIRECTOR',
        waiverReason: 'Bản vẽ tích hợp đầy đủ trên trang 3 Giấy chứng nhận đã xác thực',
        mfaTotpCode: validTotp,
      },
    );
    expect(waived.status).toBe('WAIVED_BY_DIRECTOR');
    expect(mockPrisma.vnsgAuditHashChain.create).toHaveBeenCalled();
  });

  test('TC-008: Chặn chuyển Stage 4 -> Stage 5 khi dưới 03 TSSS có chứng cứ TT 31/2024', async () => {
    mockPrisma.vnsgValuationCase.findFirst.mockResolvedValue({
      id: caseId,
      tenantId,
      caseCode: 'VNSG-2026-0001',
      currentStage: 'STAGE_4_MARKET_COMPDB',
      assignedAppraiserId: staffUserId,
      checklistItems: [],
      fieldInspections: [],
      comparableAssets: [
        { evidenceVerified: true, evidenceUrl: 'https://example.vn/1', evidenceSurveyNote: 'Đã gọi kiểm chứng thực tế' },
        { evidenceVerified: true, evidenceUrl: 'https://example.vn/2', evidenceSurveyNote: 'Đã gọi kiểm chứng thực tế' },
        { evidenceVerified: false, evidenceUrl: null, evidenceStorageKey: null, evidenceSurveyNote: 'Thiếu chứng cứ' },
      ],
      calculationSheets: [],
      certificates: [],
    });

    await expect(
      stateMachine.transitionCaseStage({
        tenantId,
        caseId,
        targetStage: 'STAGE_5_CALCULATION_AUTODOC',
        actorUserId: staffUserId,
        actorRole: 'APPRAISER_STAFF',
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'INSUFFICIENT_VERIFIED_COMPARABLES_TT31' } },
    });
  });

  test('TC-011, TC-012, TC-013 & TC-014: Cưỡng chế SoD, Thẻ TĐV NĐ 78/2024, Hiệu lực <= 6 tháng & QR Ed25519', async () => {
    const valuationDate = new Date('2026-11-01T00:00:00.000Z');
    const validTotp = generateTotpCode(mfaSecret);

    mockPrisma.vnsgValuationCase.findFirst.mockResolvedValue({
      id: caseId,
      tenantId,
      caseCode: 'VNSG-2026-0001',
      valuationDate,
      assignedAppraiserId: staffUserId,
      calculationSheets: [{ isLocked: true, concludedTotalValueVnd: '25000000000.0000' }],
    });

    // 1. Chặn SoD: người lập hồ sơ tự ký phát hành
    await expect(
      certificatesService.issueCertificate(tenantId, staffUserId, 'LICENSED_APPRAISER', {
        caseId,
        appraiserLicenseId: licenseId,
        validUntilIso: '2027-04-30T00:00:00.000Z',
        directorMfaTotp: validTotp,
        digitalSignatureHash: 'a'.repeat(64),
        publicDisplayMasked: true,
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'SOD_VIOLATION' } },
    });

    // 2. Chặn thẻ TĐV hết hạn (NĐ 78/2024)
    mockPrisma.vnsgAppraiserLicense.findFirst.mockResolvedValue({
      id: licenseId,
      tenantId,
      licenseNumber: 'XIII18.9999',
      status: 'EXPIRED',
      validFrom: new Date('2024-01-01T00:00:00.000Z'),
      validTo: new Date('2025-12-31T00:00:00.000Z'),
    });
    await expect(
      certificatesService.issueCertificate(tenantId, directorUserId, 'DIRECTOR', {
        caseId,
        appraiserLicenseId: licenseId,
        validUntilIso: '2027-04-30T00:00:00.000Z',
        directorMfaTotp: validTotp,
        digitalSignatureHash: 'a'.repeat(64),
        publicDisplayMasked: true,
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'APPRAISER_LICENSE_INVALID_ND78' } },
    });

    // 3. Chặn thời hạn hiệu lực Chứng thư vượt quá 06 tháng (Luật Giá 16/2023)
    mockPrisma.vnsgAppraiserLicense.findFirst.mockResolvedValue({
      id: licenseId,
      tenantId,
      licenseNumber: 'XIII18.1234',
      status: 'ACTIVE',
      validFrom: new Date('2025-01-01T00:00:00.000Z'),
      validTo: new Date('2028-12-31T00:00:00.000Z'),
    });
    await expect(
      certificatesService.issueCertificate(tenantId, directorUserId, 'DIRECTOR', {
        caseId,
        appraiserLicenseId: licenseId,
        validUntilIso: '2027-08-01T00:00:00.000Z',
        directorMfaTotp: validTotp,
        digitalSignatureHash: 'a'.repeat(64),
        publicDisplayMasked: true,
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'CERTIFICATE_VALIDITY_EXCEEDS_6_MONTHS' } },
    });

    // 4. Phát hành thành công & kiểm định QR Ed25519 hợp lệ + phát hiện chữ ký giả mạo
    const issued = await certificatesService.issueCertificate(tenantId, directorUserId, 'DIRECTOR', {
      caseId,
      appraiserLicenseId: licenseId,
      validUntilIso: '2027-05-01T00:00:00.000Z',
      directorMfaTotp: validTotp,
      digitalSignatureHash: 'b'.repeat(64),
      publicDisplayMasked: true,
    });

    expect(issued.certificate.certificateNumber).toContain('/CT-VNSG');
    expect(issued.publicVerifyUrl).toContain('/verify/');

    mockPrisma.vnsgCertificate.findUnique.mockResolvedValue({
      ...issued.certificate,
      tenant: { legalName: 'Công ty TĐG VALUOS', taxCode: '0312345678', mofCertificateNo: '123/TĐG-BTC' },
      appraiserLicense: { licenseNumber: 'XIII18.1234', user: { fullName: 'Nguyễn Minh Tuấn' } },
      valuationCase: { assetClass: 'REAL_ESTATE', assetName: 'Nhà phố mặt tiền Quận 3', valuationPurpose: 'Thế chấp' },
    });

    const verifiedValid = await certificatesService.verifyPublicCertificate(
      issued.certificate.verificationCode,
      issued.certificate.qrEd25519Signature,
      '127.0.0.1',
    );
    expect(verifiedValid.verificationState).toBe('VALID');

    const tamperedSig =
      (issued.certificate.qrEd25519Signature[0] === 'A' ? 'B' : 'A') +
      issued.certificate.qrEd25519Signature.slice(1);
    const verifiedTampered = await certificatesService.verifyPublicCertificate(
      issued.certificate.verificationCode,
      tamperedSig,
      '198.51.100.7',
    );
    expect(verifiedTampered.verificationState).toBe('INVALID_OR_TAMPERED');
  });
});
