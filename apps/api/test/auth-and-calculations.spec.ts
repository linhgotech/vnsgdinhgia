import { PrismaService } from '../src/common/prisma.service';
import { VnsgShieldService } from '../src/shield/shield.service';
import { AuthService } from '../src/auth/auth.service';
import { AuthCaptchaService } from '../src/auth/auth-captcha.service';
import {
  evaluateValuationSectorEligibility,
  TaxCodeLookupService,
  VALUATION_TAX_REJECT_MESSAGE,
} from '../src/auth/tax-code-lookup.service';
import { CalculationsService } from '../src/calculations/calculations.service';
import { GovernanceService } from '../src/governance/governance.service';
import { RootAdminService } from '../src/root-admin/root-admin.service';
import { validateAndExtractChecklistDocument } from '../src/checklists/document-ocr-validator';
import { AssetGroupsService } from '../src/asset-groups/asset-groups.service';
import { TemplatesService } from '../src/templates/templates.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { CasesService } from '../src/cases/cases.service';
import { GmailMailerService, normalizeSenderAddress } from '../src/auth/gmail-mailer.service';
import { resetVnsgEnvCache } from '../src/config/env';

describe('ĐỊNH GIÁ Tự Động Toàn Trình — Multi-Tenant Auth, Tax Verification, RBAC & Decimal Engine', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const tenantBId = '99999999-9999-4999-8999-999999999999';
  const userId = '22222222-2222-4222-8222-222222222222';
  const caseId = '33333333-3333-4333-8333-333333333333';

  let mockPrisma: Record<string, Record<string, jest.Mock>> & { $transaction?: jest.Mock };
  let shield: VnsgShieldService;
  let taxLookup: TaxCodeLookupService;
  let captchaService: AuthCaptchaService;
  let authService: AuthService;
  let calcService: CalculationsService;
  let rootAdminService: RootAdminService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    mockPrisma = {
      vnsgTenant: {
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          if (where?.code === 'VNSG-DEFAULT' || where?.id === tenantId) {
            return {
              id: tenantId,
              code: 'VNSG-DEFAULT',
              legalName: 'Công ty TNHH Thẩm định giá ĐỊNH GIÁ',
              taxCode: '0318889999',
              isActive: true,
              createdAt: new Date(),
            };
          }
          if (where?.id === tenantBId || where?.code === 'DG-AB12-CD34') {
            return {
              id: tenantBId,
              code: 'DG-AB12-CD34',
              legalName: 'Công ty Cổ phần Thẩm định giá Minh Phát',
              taxCode: '0312345678',
              isActive: true,
              createdAt: new Date(),
            };
          }
          return null;
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: tenantBId,
          ...data,
          createdAt: new Date(),
        })),
        update: jest.fn().mockImplementation(async ({ where, data }) => ({
          id: where.id,
          code: 'DG-AB12-CD34',
          legalName: 'Công ty Cổ phần Thẩm định giá Minh Phát',
          ...data,
        })),
        delete: jest.fn().mockResolvedValue({ id: tenantBId }),
      },
      vnsgUser: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: userId, ...data })),
        update: jest.fn().mockResolvedValue({ id: userId }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      vnsgAuthOtp: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'otp-1' }),
      },
      vnsgValuationCase: {
        findFirst: jest.fn().mockResolvedValue({
          id: caseId,
          tenantId,
          calculationSheets: [],
        }),
        update: jest.fn().mockResolvedValue({ id: caseId }),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      vnsgCalculationSheet: {
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'sheet-1', ...data })),
        findFirst: jest.fn(),
        update: jest.fn().mockImplementation(async ({ data }) => ({ id: 'sheet-1', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      vnsgNotification: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgApprovalLog: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgComparableAsset: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgFieldInspection: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgCaseChecklistItem: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgAssetProfile: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgChecklistTemplate: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgConflictEntity: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgAppraiserLicense: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgKeyVersion: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgKnowledgeChunk: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      vnsgAuditHashChain: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      vnsgSecurityEvent: {
        create: jest.fn().mockResolvedValue({ id: 'sec-1' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      vnsgSecurityRule: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    mockPrisma.$transaction = jest
      .fn()
      .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma));

    const prismaTyped = mockPrisma as unknown as PrismaService;
    shield = new VnsgShieldService(prismaTyped);
    taxLookup = new TaxCodeLookupService();
    captchaService = new AuthCaptchaService();
    authService = new AuthService(prismaTyped, shield, undefined, taxLookup, captchaService);
    calcService = new CalculationsService(prismaTyped, shield);
    rootAdminService = new RootAdminService(prismaTyped, shield);
  });

  test('Đăng ký doanh nghiệp qua MST đã kiểm tra sinh Mã tổ chức duy nhất (DG-XXXX-XXXX), chặn giả mạo MST & luồng OTP 6 số', async () => {
    // 1. Chặn đăng ký khi token xác thực MST giả mạo
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    await expect(
      authService.registerWithGmail({
        fullName: 'Trần Minh Khôi',
        email: 'khoi.tdv@gmail.com',
        password: 'DinhGiaStrong2026',
        role: 'DIRECTOR',
        taxCode: '0319998888',
        companyName: 'Công ty Tự Nhập Giả Mạo',
        taxVerificationToken: 'invalid-token',
      }),
    ).rejects.toMatchObject({ status: 400, response: { error: { code: 'TAX_VERIFICATION_INVALID' } } });

    // 2. Đăng ký hợp lệ với token xác thực MST từ TaxCodeLookupService
    const validTaxToken = taxLookup.createVerificationToken(
      '0319998888',
      'CÔNG TY TNHH THẨM ĐỊNH GIÁ MINH PHÁT',
    );
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    const registered = await authService.registerWithGmail({
      fullName: 'Trần Minh Khôi',
      email: 'khoi.tdv@gmail.com',
      password: 'DinhGiaStrong2026',
      role: 'DEPUTY_DIRECTOR',
      taxCode: '0319998888',
      companyName: 'CÔNG TY TNHH THẨM ĐỊNH GIÁ MINH PHÁT',
      taxVerificationToken: validTaxToken,
    });

    expect(registered.user.email).toBe('khoi.tdv@gmail.com');
    expect(registered.user.role).toBe('DEPUTY_DIRECTOR');
    expect(registered.user.tenantCode).toMatch(/^DG-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(registered.user.tenantName).toBe('CÔNG TY TNHH THẨM ĐỊNH GIÁ MINH PHÁT');
    expect(registered.user.permissions.canManageOrgUsers).toBe(true);
    expect(registered.user.permissions.canIssueCertificate).toBe(true);
    expect(registered.accessToken.length).toBeGreaterThan(30);

    // 3. Yêu cầu gửi OTP quên mật khẩu về Gmail
    let storedOtpHash = '';
    let storedExpiresAt = new Date(Date.now() + 300_000);
    mockPrisma.vnsgUser.findFirst.mockResolvedValue({
      id: userId,
      tenantId: tenantBId,
      email: 'khoi.tdv@gmail.com',
      isActive: true,
    });
    mockPrisma.vnsgAuthOtp.create.mockImplementation(async ({ data }) => {
      storedOtpHash = data.otpHash;
      storedExpiresAt = data.expiresAt;
      return { id: 'otp-1', ...data };
    });

    const otpRes = await authService.requestPasswordResetOtp(
      { email: 'khoi.tdv@gmail.com' },
      '127.0.0.1',
    );
    expect(otpRes.sent).toBe(true);
    expect(otpRes.delivery.devOtpCode).toMatch(/^\d{6}$/);

    // Sai OTP bị chặn
    mockPrisma.vnsgAuthOtp.findFirst.mockResolvedValue({
      id: 'otp-1',
      email: 'khoi.tdv@gmail.com',
      purpose: 'RESET_PASSWORD',
      otpHash: storedOtpHash,
      attempts: 0,
      maxAttempts: 5,
      expiresAt: storedExpiresAt,
      consumedAt: null,
    });
    await expect(
      authService.verifyOtpCode({
        email: 'khoi.tdv@gmail.com',
        otpCode: '000000',
        purpose: 'RESET_PASSWORD',
      }),
    ).rejects.toMatchObject({ status: 400, response: { error: { code: 'OTP_INVALID' } } });

    // Đúng OTP đặt lại mật khẩu thành công
    const resetRes = await authService.resetPasswordWithOtp(
      {
        email: 'khoi.tdv@gmail.com',
        otpCode: otpRes.delivery.devOtpCode!,
        newPassword: 'NewStrongPass2026',
      },
      '127.0.0.1',
    );
    expect(resetRes.reset).toBe(true);
    expect(mockPrisma.vnsgUser.update).toHaveBeenCalled();
  });

  test('Đăng nhập tự động định tuyến theo Tổ chức (không cần nhập Mã tổ chức) & Khóa 5s + CAPTCHA sau 3 lần sai', async () => {
    const validHash = shield.crypto.hashPassword('DinhGiaStrong2026');
    const orgB = {
      id: tenantBId,
      code: 'DG-AB12-CD34',
      legalName: 'Công ty Cổ phần Thẩm định giá Minh Phát',
      taxCode: '0312345678',
      isActive: true,
    };

    // 1. Đăng nhập chỉ cần Gmail + Mật khẩu -> tự động nhận diện Tổ chức B
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: userId,
      tenantId: tenantBId,
      email: 'nhansu.minhphat@gmail.com',
      fullName: 'Nguyễn Văn B',
      role: 'APPRAISER_STAFF',
      passwordHash: validHash,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      isActive: true,
      tenant: orgB,
    });
    const loginOk = await authService.login(
      {
        email: 'nhansu.minhphat@gmail.com',
        password: 'DinhGiaStrong2026',
        rememberMe: false,
      },
      '10.10.0.1',
    );
    expect(loginOk.user.tenantId).toBe(tenantBId);
    expect(loginOk.user.tenantCode).toBe('DG-AB12-CD34');
    expect(loginOk.user.tenantName).toBe('Công ty Cổ phần Thẩm định giá Minh Phát');

    // 2. Nhập sai 3 lần liên tiếp -> khóa 5s + bật bắt buộc CAPTCHA
    const attackerIp = '10.10.0.99';
    mockPrisma.vnsgUser.findFirst.mockResolvedValue({
      id: userId,
      tenantId: tenantBId,
      email: 'nhansu.minhphat@gmail.com',
      fullName: 'Nguyễn Văn B',
      role: 'APPRAISER_STAFF',
      passwordHash: validHash,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      isActive: true,
      tenant: orgB,
    });

    for (let i = 1; i <= 2; i += 1) {
      await expect(
        authService.login(
          { email: 'nhansu.minhphat@gmail.com', password: 'WrongPassword123', rememberMe: false },
          attackerIp,
        ),
      ).rejects.toMatchObject({ status: 401, response: { error: { code: 'AUTH_INVALID_CREDENTIALS' } } });
    }

    // Lần sai thứ 3 kích hoạt khóa 5 giây + captchaRequired: true
    await expect(
      authService.login(
        { email: 'nhansu.minhphat@gmail.com', password: 'WrongPassword123', rememberMe: false },
        attackerIp,
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: {
        error: {
          code: 'AUTH_INVALID_CREDENTIALS',
          details: { failedAttempts: 3, lockSeconds: 5, captchaRequired: true },
        },
      },
    });

    // Thử ngay trong lúc đang khóa 5s -> bị chặn 429 AUTH_TEMP_LOCKED
    await expect(
      authService.login(
        { email: 'nhansu.minhphat@gmail.com', password: 'DinhGiaStrong2026', rememberMe: false },
        attackerIp,
      ),
    ).rejects.toMatchObject({ status: 429, response: { error: { code: 'AUTH_TEMP_LOCKED' } } });

    // 3. Kiểm chứng CAPTCHA single-use ký HMAC-SHA256
    const challenge = captchaService.generateChallenge();
    expect(challenge.svgDataUri.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(challenge.testCode).toMatch(/^[A-Z0-9]{5}$/);
    expect(captchaService.verifyChallenge(challenge.captchaToken, 'WRONG')).toBe(false);
    expect(captchaService.verifyChallenge(challenge.captchaToken, challenge.testCode!)).toBe(true);
    // Không thể replay lại mã CAPTCHA đã dùng
    expect(captchaService.verifyChallenge(challenge.captchaToken, challenge.testCode!)).toBe(false);
  });

  test('Kiểm tra lĩnh vực Thẩm định giá cho Mã số thuế TĐG & Khóa đếm ngược 15 giây chống spam', async () => {
    // 1. Doanh nghiệp có tên Thẩm định giá -> Đạt
    expect(
      evaluateValuationSectorEligibility({
        companyName: 'CÔNG TY CỔ PHẦN THẨM ĐỊNH GIÁ HOÀNG QUÂN',
        statusText: 'Đang hoạt động',
      }).eligible,
    ).toBe(true);

    // 2. Doanh nghiệp kiểm toán/tư vấn có ngành nghề Hoạt động thẩm định giá -> Đạt
    expect(
      evaluateValuationSectorEligibility({
        companyName: 'CÔNG TY TNHH KIỂM TOÁN VÀ TƯ VẤN ABC',
        statusText: 'Đang hoạt động',
        businessLinesText: '6920 Hoạt động kế toán; 7490 Chi tiết: Hoạt động thẩm định giá',
      }).eligible,
    ).toBe(true);

    // 3. Doanh nghiệp KHÔNG hoạt động Thẩm định giá -> Chặn
    expect(
      evaluateValuationSectorEligibility({
        companyName: 'CÔNG TY CỔ PHẦN SỮA VIỆT NAM',
        statusText: 'Đang hoạt động',
        businessLinesText: '1050 Chế biến sữa và các sản phẩm từ sữa',
      }).eligible,
    ).toBe(false);

    // 4. Doanh nghiệp đã ngừng hoạt động -> Chặn
    expect(
      evaluateValuationSectorEligibility({
        companyName: 'CÔNG TY TNHH THẨM ĐỊNH GIÁ ĐÃ GIẢI THỂ',
        statusText: 'Người nộp thuế ngừng hoạt động nhưng chưa hoàn thành thủ tục đóng MST',
      }).eligible,
    ).toBe(false);

    // 5. Sai định dạng MST trả đúng thông báo chuẩn & lần bấm kế tiếp trong 15s bị khóa TAX_LOOKUP_COOLDOWN
    await expect(taxLookup.lookupTaxCode('12345', '10.20.30.40')).rejects.toMatchObject({
      status: 400,
      response: {
        error: {
          code: 'TAX_CODE_INVALID_OR_NON_VALUATION',
          message: VALUATION_TAX_REJECT_MESSAGE,
        },
      },
    });
    await expect(taxLookup.lookupTaxCode('0312345678', '10.20.30.40')).rejects.toMatchObject({
      status: 429,
      response: { error: { code: 'TAX_LOOKUP_COOLDOWN' } },
    });
  });

  test('Bảng tính No-Excel Decimal hỗ trợ đủ 4 phương pháp (So sánh TT42, Chi phí TT32, DCF TT36, Royalty TT37)', async () => {
    const compEval = await calcService.evaluateAndSave(tenantId, userId, {
      caseId,
      methodCode: 'COMPARISON_RE_TT42',
      subjectAreaOrUnit: 82,
      comparisonRows: [
        { id: 'c1', title: 'TSSS-1', rawUnitPriceVnd: 300_000_000, locationAdjPct: 20, timeAdjPct: -15, legalAdjPct: 0, physicalAdjPct: 0, weight: 1 },
        { id: 'c2', title: 'TSSS-2', rawUnitPriceVnd: 310_000_000, locationAdjPct: -4, timeAdjPct: 2, legalAdjPct: 0, physicalAdjPct: 0, weight: 1 },
        { id: 'c3', title: 'TSSS-3', rawUnitPriceVnd: 295_000_000, locationAdjPct: 3, timeAdjPct: 1, legalAdjPct: 0, physicalAdjPct: 0, weight: 1 },
      ],
    });
    expect(compEval.alerts.length).toBeGreaterThan(0);

    mockPrisma.vnsgCalculationSheet.findFirst.mockResolvedValue({
      id: 'sheet-1',
      tenantId,
      caseId,
      versionNo: 1,
      concludedTotalValueVnd: compEval.sheet.concludedTotalValueVnd,
      complianceAlertsJson: compEval.alerts,
      overrideJustification: null,
    });
    await expect(
      calcService.lockCalculationSheet(tenantId, 'sheet-1', userId, 'Ngắn quá'),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'CALCULATION_ALERTS_REQUIRE_JUSTIFICATION' } },
    });

    const costEval = await calcService.evaluateAndSave(tenantId, userId, {
      caseId,
      methodCode: 'COST_REPLACEMENT_TT32',
      subjectAreaOrUnit: 1,
      costInput: {
        replacementCostNewVnd: 10_000_000_000,
        physicalDepreciationPct: 20,
        functionalObsolescencePct: 10,
        economicObsolescencePct: 0,
        landValueVnd: 0,
      },
    });
    expect(costEval.sheet.concludedTotalValueVnd).toBe('7200000000.0000');

    await expect(
      calcService.evaluateAndSave(tenantId, userId, {
        caseId,
        methodCode: 'DCF_NAV_ENTERPRISE_TT36',
        subjectAreaOrUnit: 1,
        dcfInput: {
          projectedFcffVnd: [1000, 1100, 1200],
          waccPct: 4,
          terminalGrowthPct: 5,
          cashAndEquivalentsVnd: 0,
          totalInterestBearingDebtVnd: 0,
          ownershipSharePct: 100,
        },
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'INVALID_WACC_GROWTH_TT36' } },
    });

    const royaltyEval = await calcService.evaluateAndSave(tenantId, userId, {
      caseId,
      methodCode: 'ROYALTY_INTANGIBLE_TT37',
      subjectAreaOrUnit: 1,
      royaltyInput: {
        projectedRevenueVnd: [10_000_000_000, 12_000_000_000, 14_000_000_000],
        royaltyRatePct: 5,
        corporateTaxRatePct: 20,
        discountRatePct: 12,
      },
    });
    expect(Number(royaltyEval.sheet.concludedTotalValueVnd)).toBeGreaterThan(1_000_000_000);
  });

  test('Phân quyền Tổ chức & Quản trị Đa Cấp: Chủ DN tạo nhân sự nghiệp vụ, SUPER_ADMIN chỉ vô hiệu hóa (không xóa), ROOT_ADMIN toàn quyền', async () => {
    const governanceService = new GovernanceService(
      mockPrisma as unknown as PrismaService,
      shield,
    );

    // 1. Giám đốc / Phó Giám đốc ĐƯỢC PHÉP tạo nhân sự nghiệp vụ trong tổ chức của mình
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    const createdByDirector = await governanceService.createUser(
      tenantBId,
      { userId, role: 'DIRECTOR' },
      {
        fullName: 'Trần Quốc Bảo',
        email: 'tdv.orgB@gmail.com',
        password: 'StrongPassword2026',
        role: 'LICENSED_APPRAISER',
      },
    );
    expect(createdByDirector.email).toBe('tdv.orgb@gmail.com');
    expect(createdByDirector.role).toBe('LICENSED_APPRAISER');

    // 2. Giám đốc KHÔNG được tự nâng quyền tạo SUPER_ADMIN hoặc ROOT_ADMIN
    await expect(
      governanceService.createUser(
        tenantBId,
        { userId, role: 'DEPUTY_DIRECTOR' },
        {
          fullName: 'Escalation Test',
          email: 'escalate@gmail.com',
          password: 'StrongPassword2026',
          role: 'SUPER_ADMIN',
        },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'PRIVILEGE_ESCALATION_BLOCKED' } },
    });

    // 3. SUPER_ADMIN KHÔNG được tạo User mới (chỉ xem & vô hiệu hóa)
    await expect(
      governanceService.createUser(
        tenantId,
        { userId, role: 'SUPER_ADMIN' },
        {
          fullName: 'Blocked Create',
          email: 'blocked@gmail.com',
          password: 'StrongPassword2026',
          role: 'APPRAISER_STAFF',
        },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'USER_CREATE_FORBIDDEN' } },
    });

    // 4. SUPER_ADMIN được vô hiệu hóa tổ chức khác, nhưng BỊ CHẶN kích hoạt lại & BỊ CHẶN xóa tổ chức
    const disabledOrg = await rootAdminService.updateOrganizationStatus(
      tenantId,
      { userId, role: 'SUPER_ADMIN' },
      tenantBId,
      { isActive: false },
    );
    expect(disabledOrg.isActive).toBe(false);

    await expect(
      rootAdminService.updateOrganizationStatus(
        tenantId,
        { userId, role: 'SUPER_ADMIN' },
        tenantBId,
        { isActive: true },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    await expect(
      rootAdminService.deleteOrganization(
        tenantId,
        { userId, role: 'SUPER_ADMIN' },
        tenantBId,
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    // 5. ROOT_ADMIN ĐƯỢC PHÉP xóa tổ chức khác thành công
    const deletedOrg = await rootAdminService.deleteOrganization(
      tenantId,
      { userId, role: 'ROOT_ADMIN' },
      tenantBId,
    );
    expect(deletedOrg.deleted).toBe(true);
    expect(deletedOrg.tenantCode).toBe('DG-AB12-CD34');
  });

  test('Kiểm tra OCR Chứng từ từng bước: chấp nhận Sổ hồng hợp lệ + autofill, chặn file sai loại & file giả mạo magic bytes', () => {
    // 1. Sổ hồng PDF hợp lệ -> tự động nhận diện & bóc tách thông tin autofill
    const validPdf = Buffer.from(
      '%PDF-1.4\nGIAY CHUNG NHAN QUYEN SU DUNG DAT\nSo vao so: CS123456\nThua dat so: 48, To ban do so: 12\nDien tich dat: 125.5 m2\nDia chi: 120 Nguyen Thi Minh Khai, Quan 1, TP Ho Chi Minh\n%%EOF',
      'utf8',
    ).toString('base64');

    const okResult = validateAndExtractChecklistDocument({
      itemCode: 'RE_GCN_QSDD',
      itemName: 'Giấy chứng nhận quyền sử dụng đất (Sổ hồng)',
      fileName: 'so_hong_quan1.pdf',
      mimeType: 'application/pdf',
      contentBase64: validPdf,
    });
    expect(okResult.valid).toBe(true);
    expect(okResult.confidenceScore).toBeGreaterThanOrEqual(0.86);
    expect(okResult.autofillAreaM2).toBe('125.5');
    expect(okResult.extractedFields.soThua).toBe('48');
    expect(okResult.extractedFields.toBanDo).toBe('12');

    // 2. Người dùng cố tình up Giấy đăng ký xe vào mục Sổ hồng BĐS -> Bị chặn ngay!
    const wrongVehiclePdf = Buffer.from(
      '%PDF-1.4\nGIAY DANG KY XE O TO\nBien so xe: 51H-888.99\nSo khung: RLH12345678\nSo may: K20Z12345\n%%EOF',
      'utf8',
    ).toString('base64');

    const mismatchResult = validateAndExtractChecklistDocument({
      itemCode: 'RE_GCN_QSDD',
      itemName: 'Giấy chứng nhận quyền sử dụng đất (Sổ hồng)',
      fileName: 'cavet_xe_oto.pdf',
      mimeType: 'application/pdf',
      contentBase64: wrongVehiclePdf,
    });
    expect(mismatchResult.valid).toBe(false);
    expect(mismatchResult.rejectionReason).toContain('tải nhầm chứng từ');

    // 3. Tệp giả mạo đuôi .pdf (thực chất là .exe MZ header) -> Bị chặn ở tầng Magic Bytes!
    const forgedExeAsPdf = Buffer.from('MZ\x90\x00FAKE_EXE_PAYLOAD', 'binary').toString('base64');
    const forgedResult = validateAndExtractChecklistDocument({
      itemCode: 'RE_GCN_QSDD',
      itemName: 'Giấy chứng nhận quyền sử dụng đất',
      fileName: 'so_hong_gia_mao.pdf',
      mimeType: 'application/pdf',
      contentBase64: forgedExeAsPdf,
    });
    expect(forgedResult.valid).toBe(false);
    expect(forgedResult.detectedCategory).toContain('không hợp lệ');
  });

  test('Bảo vệ 5 Nhóm Tài sản chuẩn Hệ thống (chỉ ROOT_ADMIN được sửa/xóa) & Cho phép Tổ chức tự tạo Nhóm riêng', async () => {
    const coreGroupId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const customGroupId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    mockPrisma.vnsgAssetGroup = {
      count: jest.fn().mockResolvedValue(5),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockImplementation(async ({ where }) => {
        if (where.id === coreGroupId) {
          return {
            id: coreGroupId,
            tenantId: null,
            code: 'REAL_ESTATE',
            shortCode: 'BĐS',
            name: 'Bất động sản',
            legalRef: 'Thông tư 42/2024/TT-BTC',
            description: 'Nhóm lõi',
            defaultValuationMethod: 'COMPARISON_RE_TT42',
            colorHex: '#3B7BF8',
            isSystemCore: true,
            isActive: true,
            sortOrder: 10,
            updatedAt: new Date(),
          };
        }
        if (where.id === customGroupId) {
          return {
            id: customGroupId,
            tenantId: tenantBId,
            code: 'SOLAR_PLANT',
            shortCode: 'ĐMT',
            name: 'Dự án Điện mặt trời',
            legalRef: 'TT 30–42/2024',
            description: 'Nhà máy điện mặt trời áp mái',
            defaultValuationMethod: 'DCF_NAV_ENTERPRISE_TT36',
            colorHex: '#F59E0B',
            isSystemCore: false,
            isActive: true,
            sortOrder: 100,
            updatedAt: new Date(),
          };
        }
        return null;
      }),
      create: jest.fn().mockImplementation(async ({ data }) => ({
        id: customGroupId,
        ...data,
        updatedAt: new Date(),
      })),
      update: jest.fn().mockImplementation(async ({ where, data }) => ({
        id: where.id,
        tenantId: null,
        code: 'REAL_ESTATE',
        shortCode: 'BĐS',
        name: data.name ?? 'Bất động sản',
        legalRef: 'Thông tư 42/2024/TT-BTC',
        description: 'Nhóm lõi',
        defaultValuationMethod: 'COMPARISON_RE_TT42',
        colorHex: '#3B7BF8',
        isSystemCore: true,
        isActive: true,
        sortOrder: 10,
        updatedAt: new Date(),
      })),
      delete: jest.fn().mockResolvedValue({ id: customGroupId }),
    };

    const assetGroupsService = new AssetGroupsService(
      mockPrisma as unknown as PrismaService,
      shield,
    );

    // 1. Giám đốc Tổ chức tạo nhóm riêng thành công
    const createdCustom = await assetGroupsService.createCustomGroup(
      tenantBId,
      { userId, role: 'DIRECTOR' },
      {
        code: 'SOLAR_PLANT',
        shortCode: 'ĐMT',
        name: 'Dự án Điện mặt trời',
        legalRef: 'TT 30–42/2024',
        description: 'Nhà máy điện mặt trời áp mái và trang trại năng lượng tái tạo',
        defaultValuationMethod: 'DCF_NAV_ENTERPRISE_TT36',
        colorHex: '#F59E0B',
        sortOrder: 100,
      },
    );
    expect(createdCustom.code).toBe('SOLAR_PLANT');
    expect(createdCustom.isSystemCore).toBe(false);

    // 2. Giám đốc & SUPER_ADMIN bị chặn sửa/xóa 5 Nhóm chuẩn Hệ thống (403 ROOT_ADMIN_REQUIRED)
    await expect(
      assetGroupsService.updateGroup(
        tenantBId,
        { userId, role: 'DIRECTOR' },
        coreGroupId,
        { name: 'Cố sửa nhóm lõi' },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    await expect(
      assetGroupsService.deleteGroup(tenantBId, { userId, role: 'SUPER_ADMIN' }, coreGroupId),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    // 3. ROOT_ADMIN ĐƯỢC PHÉP chỉnh sửa Nhóm chuẩn Hệ thống
    const rootEdited = await assetGroupsService.updateGroup(
      tenantId,
      { userId, role: 'ROOT_ADMIN' },
      coreGroupId,
      { name: 'Bất động sản (Cập nhật Root)' },
    );
    expect(rootEdited.name).toBe('Bất động sản (Cập nhật Root)');

    // 4. Giám đốc được xóa nhóm riêng thuộc tổ chức của mình
    const deletedCustom = await assetGroupsService.deleteGroup(
      tenantBId,
      { userId, role: 'DIRECTOR' },
      customGroupId,
    );
    expect(deletedCustom.deleted).toBe(true);
  });

  test('Thư viện Mẫu biểu Tổ chức & Học bố cục Chứng thư chặn tệp giả mạo + Mailer OTP đa kênh hoạt động chuẩn', async () => {
    mockPrisma.vnsgOrgBranding = {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ tenantId }),
    };

    const templatesService = new TemplatesService(
      mockPrisma as unknown as PrismaService,
      shield,
    );

    // Chặn file mẫu chứng thư giả mạo magic bytes
    const badSampleB64 = Buffer.from('NOT_A_DOCX_OR_PDF_FILE', 'utf8').toString('base64');
    await expect(
      templatesService.analyzeCertificateSample(tenantId, userId, {
        fileName: 'mau_chung_thu.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        contentBase64: badSampleB64,
      }),
    ).rejects.toMatchObject({
      status: 422,
      response: { error: { code: 'INVALID_CERTIFICATE_SAMPLE' } },
    });

    // Kiểm tra chuẩn hóa RESEND_FROM_EMAIL tránh lỗi bọc kép `Name <Name <email>>`
    const parsedWithDisplayName = normalizeSenderAddress(
      'ĐỊNH GIÁ Tự Động Toàn Trình <no-reply@lamthutuc.vn>',
      'ĐỊNH GIÁ Tự Động Toàn Trình',
    );
    expect(parsedWithDisplayName?.email).toBe('no-reply@lamthutuc.vn');
    expect(parsedWithDisplayName?.asciiFormatted).toBe(
      'DINH GIA Tu Dong Toan Trinh <no-reply@lamthutuc.vn>',
    );
    expect(parsedWithDisplayName?.asciiFormatted).not.toContain('<<');

    const parsedDoubleWrapped = normalizeSenderAddress(
      '"ĐỊNH GIÁ <ĐỊNH GIÁ <otp@lamthutuc.vn>>"',
      'ĐỊNH GIÁ',
    );
    expect(parsedDoubleWrapped?.email).toBe('otp@lamthutuc.vn');

    const parsedBareEmail = normalizeSenderAddress('no-reply@lamthutuc.vn', 'ĐỊNH GIÁ');
    expect(parsedBareEmail?.email).toBe('no-reply@lamthutuc.vn');
    expect(parsedBareEmail?.asciiFormatted).toBe('DINH GIA <no-reply@lamthutuc.vn>');

    // Kiểm tra fallback default onboarding@resend.dev khi chỉ có RESEND_API_KEY mà thiếu RESEND_FROM_EMAIL
    const parsedDefaultFallback = normalizeSenderAddress(undefined, 'ĐỊNH GIÁ', 'onboarding@resend.dev');
    expect(parsedDefaultFallback?.email).toBe('onboarding@resend.dev');

    // Kiểm tra Mailer OTP ở chế độ test/local fallback an toàn
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
    delete process.env.BREVO_API_KEY;
    delete process.env.GMAIL_WEBHOOK_URL;
    resetVnsgEnvCache();

    const mailer = new GmailMailerService();
    const delivery = await mailer.sendOtpEmail({
      toEmail: 'kiemthu@gmail.com',
      otpCode: '654321',
      purpose: 'RESET_PASSWORD',
      expiresMinutes: 5,
    });
    expect(delivery.channel).toBe('DEV_PREVIEW');
    expect(delivery.devOtpCode).toBe('654321');
  });

  test('Tách biệt Quản trị Tổng thể (ROOT_ADMIN / SUPER_ADMIN): không thuộc Công ty nào, ẩn tuyệt đối ROOT_ADMIN khỏi SUPER_ADMIN, Log & Thông báo 24h đúng phân quyền', async () => {
    const validHash = shield.crypto.hashPassword('DinhGiaStrong2026');
    const rootUserId = '44444444-4444-4444-8444-444444444444';
    const superUserId = '55555555-5555-4555-8555-555555555555';
    const orgUserId = '66666666-6666-4666-8666-666666666666';

    // 1. SUPER_ADMIN đăng nhập -> tenantName = Quản trị Tổng thể Hệ thống, không có quyền nghiệp vụ định giá
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: superUserId,
      tenantId,
      email: 'super@gmail.com',
      fullName: 'Quản trị Hệ thống',
      role: 'SUPER_ADMIN',
      passwordHash: validHash,
      mfaEnabled: false,
      mfaSecretEncrypted: null,
      isActive: true,
      tenant: {
        id: tenantId,
        code: 'VNSG-DEFAULT',
        legalName: 'Công ty TNHH Thẩm định giá ĐỊNH GIÁ',
        taxCode: '0318889999',
        isActive: true,
      },
    });
    const superLogin = await authService.login(
      { email: 'super@gmail.com', password: 'DinhGiaStrong2026', rememberMe: false },
      '10.20.0.1',
    );
    expect(superLogin.user.tenantCode).toBe('SYSTEM-GOV');
    expect(superLogin.user.tenantName).toBe('Quản trị Tổng thể Hệ thống');
    expect(superLogin.user.permissions.canCreateCase).toBe(false);
    expect(superLogin.user.permissions.canVerifyChecklist).toBe(false);
    expect(superLogin.user.permissions.canIssueCertificate).toBe(false);
    expect(superLogin.user.permissions.dashboardSubtitle).not.toMatch(/root/i);

    // 2. listUserLogs: SUPER_ADMIN tuyệt đối KHÔNG thấy log của ROOT_ADMIN hoặc SYSTEM_MODULE
    const now = new Date();
    mockPrisma.vnsgAuditHashChain.findMany.mockResolvedValue([
      {
        id: 'log-root',
        tenantId,
        sequenceNo: BigInt(3),
        entityType: 'SYSTEM_MODULE',
        entityId: 'mod-1',
        action: 'SYSTEM_MODULE_UPDATED',
        actorUserId: rootUserId,
        payloadJson: { moduleCode: 'MOD_CORE' },
        recordHash: 'hash-root',
        createdAt: now,
      },
      {
        id: 'log-super',
        tenantId: tenantBId,
        sequenceNo: BigInt(2),
        entityType: 'ORGANIZATION',
        entityId: tenantBId,
        action: 'ORGANIZATION_DISABLED',
        actorUserId: superUserId,
        payloadJson: { reason: 'Quá hạn thanh toán' },
        recordHash: 'hash-super',
        createdAt: now,
      },
      {
        id: 'log-org',
        tenantId: tenantBId,
        sequenceNo: BigInt(1),
        entityType: 'CHECKLIST_ITEM',
        entityId: 'cl-1',
        action: 'CHECKLIST_REJECTED',
        actorUserId: orgUserId,
        payloadJson: { caseId, reason: 'Ảnh sổ hồng bị mờ góc phải' },
        recordHash: 'hash-org',
        createdAt: now,
      },
    ]);
    mockPrisma.vnsgUser.findMany.mockResolvedValue([
      { id: rootUserId, tenantId, fullName: 'Root Master', email: 'root@gmail.com', role: 'ROOT_ADMIN' },
      { id: superUserId, tenantId, fullName: 'Admin Tổng thể', email: 'super@gmail.com', role: 'SUPER_ADMIN' },
      { id: orgUserId, tenantId: tenantBId, fullName: 'Chuyên viên Minh Phát', email: 'nv@gmail.com', role: 'APPRAISER_STAFF' },
    ]);
    mockPrisma.vnsgTenant.findMany.mockResolvedValue([
      { id: tenantBId, code: 'DG-AB12-CD34', legalName: 'Công ty Cổ phần Thẩm định giá Minh Phát', isActive: true },
    ]);

    const superLogs = await rootAdminService.listUserLogs('SUPER_ADMIN', { page: 1, pageSize: 10 });
    expect(superLogs.items.some((i) => i.actorRole === 'ROOT_ADMIN')).toBe(false);
    expect(superLogs.items.some((i) => i.entityType === 'SYSTEM_MODULE')).toBe(false);
    expect(superLogs.availableUsers.some((u) => u.role === 'ROOT_ADMIN')).toBe(false);
    expect(superLogs.items.length).toBe(2);

    const rootLogs = await rootAdminService.listUserLogs('ROOT_ADMIN', { page: 1, pageSize: 10 });
    expect(rootLogs.items.length).toBe(3);

    // 3. NotificationsService 24h feed: SUPER_ADMIN chỉ thấy User Logs (ẩn ROOT_ADMIN), ROOT_ADMIN thấy cả System Logs
    const notifService = new NotificationsService(mockPrisma as unknown as PrismaService);
    const superFeed = await notifService.listForUser(tenantId, superUserId, 'SUPER_ADMIN');
    expect(superFeed.items.some((n) => n.message.includes('Root Master'))).toBe(false);
    expect(superFeed.items.some((n) => n.source === 'ADMIN_SYSTEM_LOG')).toBe(false);
    expect(superFeed.items.every((n) => n.source === 'ADMIN_USER_LOG')).toBe(true);

    const rootFeed = await notifService.listForUser(tenantId, rootUserId, 'ROOT_ADMIN');
    expect(rootFeed.items.some((n) => n.source === 'ADMIN_SYSTEM_LOG' && n.category === 'SYSTEM_LOG_24H')).toBe(true);

    // 4. CasesService.listOrganizationCaseLogs: cô lập đúng Tổ chức B, trích xuất được nguyên do và ẩn tài khoản quản trị hệ thống
    mockPrisma.vnsgValuationCase.findMany = jest.fn().mockResolvedValue([
      { id: caseId, caseCode: 'VNSG-2026-0001', assetName: 'Nhà phố Nguyễn Đình Chiểu', assetClass: 'REAL_ESTATE', currentStage: 'STAGE_2_CHECKLIST_OCR' },
    ]);
    const casesService = new CasesService(
      mockPrisma as unknown as PrismaService,
      shield,
      {} as never,
    );
    const orgCaseLogs = await casesService.listOrganizationCaseLogs(tenantBId, { page: 1, pageSize: 10 });
    expect(orgCaseLogs.items.length).toBe(1);
    expect(orgCaseLogs.items[0].caseCode).toBe('VNSG-2026-0001');
    expect(orgCaseLogs.items[0].reason).toBe('Ảnh sổ hồng bị mờ góc phải');
    expect(orgCaseLogs.items.every((i) => i.actorRole !== 'ROOT_ADMIN' && i.actorRole !== 'SUPER_ADMIN')).toBe(true);
  });
});
