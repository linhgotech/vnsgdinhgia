import { PrismaService } from '../src/common/prisma.service';
import { VnsgShieldService } from '../src/shield/shield.service';
import { AuthService } from '../src/auth/auth.service';
import { TaxCodeLookupService } from '../src/auth/tax-code-lookup.service';
import { CalculationsService } from '../src/calculations/calculations.service';
import { GovernanceService } from '../src/governance/governance.service';
import { RootAdminService } from '../src/root-admin/root-admin.service';

describe('ĐỊNH GIÁ Tự Động Toàn Trình — Multi-Tenant Auth, Tax Verification, RBAC & Decimal Engine', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const tenantBId = '99999999-9999-4999-8999-999999999999';
  const userId = '22222222-2222-4222-8222-222222222222';
  const caseId = '33333333-3333-4333-8333-333333333333';

  let mockPrisma: Record<string, Record<string, jest.Mock>> & { $transaction?: jest.Mock };
  let shield: VnsgShieldService;
  let taxLookup: TaxCodeLookupService;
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
    authService = new AuthService(prismaTyped, shield, undefined, taxLookup);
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

  test('Kiểm tra cấu trúc Mã tổ chức chặt chẽ & Cô lập đăng nhập giữa các tổ chức (Multi-Tenant Isolation)', async () => {
    // 1. Mã tổ chức sai cấu trúc bị chặn ngay lập tức trước khi truy vấn DB
    await expect(authService.verifyTenantCode('INVALID-RANDOM-123', '10.0.0.1')).rejects.toMatchObject({
      status: 400,
      response: { error: { code: 'INVALID_TENANT_CODE_FORMAT' } },
    });

    // 2. Mã tổ chức đúng cấu trúc trả về tên công ty
    const verified = await authService.verifyTenantCode('DG-AB12-CD34', '10.0.0.1');
    expect(verified.verified).toBe(true);
    expect(verified.legalName).toBe('Công ty Cổ phần Thẩm định giá Minh Phát');

    // 3. Nhân sự của tổ chức A KHÔNG thể đăng nhập bằng Mã tổ chức B
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    await expect(
      authService.login({
        tenantCode: 'DG-AB12-CD34',
        email: 'nhansu.orgA@gmail.com',
        password: 'DinhGiaStrong2026',
        rememberMe: false,
      }),
    ).rejects.toMatchObject({ status: 401, response: { error: { code: 'AUTH_INVALID_CREDENTIALS' } } });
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
});
