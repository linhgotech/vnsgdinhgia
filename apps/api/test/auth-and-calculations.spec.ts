import { PrismaService } from '../src/common/prisma.service';
import { VnsgShieldService } from '../src/shield/shield.service';
import { AuthService } from '../src/auth/auth.service';
import { CalculationsService } from '../src/calculations/calculations.service';
import { GovernanceService } from '../src/governance/governance.service';

describe('ĐỊNH GIÁ Toàn Trình — Gmail OTP Auth & 4-Method Decimal Calculation Engine', () => {
  const tenantId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const caseId = '33333333-3333-4333-8333-333333333333';

  let mockPrisma: Record<string, Record<string, jest.Mock>>;
  let shield: VnsgShieldService;
  let authService: AuthService;
  let calcService: CalculationsService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    mockPrisma = {
      vnsgTenant: {
        findUnique: jest.fn().mockResolvedValue({
          id: tenantId,
          code: 'VNSG-DEFAULT',
          legalName: 'Tổ chức ĐỊNH GIÁ Toàn Trình',
          taxCode: '0312345678',
          isActive: true,
        }),
        create: jest.fn(),
      },
      vnsgUser: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: userId, ...data })),
        update: jest.fn().mockResolvedValue({ id: userId }),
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
      },
      vnsgCalculationSheet: {
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'sheet-1', ...data })),
        findFirst: jest.fn(),
        update: jest.fn().mockImplementation(async ({ data }) => ({ id: 'sheet-1', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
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
    calcService = new CalculationsService(prismaTyped, shield);
  });

  test('Đăng ký Gmail cấp đúng ma trận phân quyền RBAC và luồng Quên mật khẩu OTP 6 số hoạt động chặt chẽ', async () => {
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    const registered = await authService.registerWithGmail({
      fullName: 'Trần Minh Khôi',
      email: 'khoi.tdv@gmail.com',
      password: 'DinhGiaStrong2026',
      role: 'DIRECTOR',
      tenantCode: 'VNSG-DEFAULT',
    });

    expect(registered.user.email).toBe('khoi.tdv@gmail.com');
    expect(registered.user.permissions.canIssueCertificate).toBe(true);
    expect(registered.user.permissions.canWaiveChecklist).toBe(true);
    expect(registered.accessToken.length).toBeGreaterThan(30);

    // Yêu cầu gửi OTP quên mật khẩu về Gmail
    let storedOtpHash = '';
    let storedExpiresAt = new Date(Date.now() + 300_000);
    mockPrisma.vnsgUser.findFirst.mockResolvedValue({
      id: userId,
      tenantId,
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

  test('Bảng tính No-Excel Decimal hỗ trợ đủ 4 phương pháp (So sánh TT42, Chi phí TT32, DCF TT36, Royalty TT37)', async () => {
    // 1. So sánh BĐS (TT 42) vượt ngưỡng gộp > 30% -> cảnh báo & chặn chốt khi thiếu giải trình >= 50 ký tự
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

    // 2. Chi phí thay thế MMTB (TT 32)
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

    // 3. DCF Doanh nghiệp (TT 36) chặn WACC <= g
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

    // 4. Relief from Royalty Vô hình (TT 37)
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

  test('GovernanceService thực thi chặt đặc quyền ROOT_ADMIN (toàn quyền CRUD) và giới hạn quản trị viên khác chỉ được vô hiệu hóa', async () => {
    const governanceService = new GovernanceService(
      mockPrisma as unknown as PrismaService,
      shield,
    );

    // 1. DIRECTOR / SUPER_ADMIN KHÔNG được phép tạo tài khoản mới (chỉ ROOT_ADMIN được tạo)
    await expect(
      governanceService.createUser(
        tenantId,
        { userId, role: 'DIRECTOR' },
        {
          fullName: 'Test Escalation',
          email: 'escalate@gmail.com',
          password: 'StrongPassword2026',
          role: 'LICENSED_APPRAISER',
        },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    // 2. ROOT_ADMIN tạo thành công tài khoản LICENSED_APPRAISER
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce(null);
    const created = await governanceService.createUser(
      tenantId,
      { userId, role: 'ROOT_ADMIN' },
      {
        fullName: 'Trần Quốc Bảo',
        email: 'tdv.test@gmail.com',
        password: 'StrongPassword2026',
        role: 'LICENSED_APPRAISER',
      },
    );
    expect(created.email).toBe('tdv.test@gmail.com');
    expect(created.role).toBe('LICENSED_APPRAISER');

    // 3. SUPER_ADMIN KHÔNG được đổi vai trò người khác (chỉ được vô hiệu hóa)
    const staffId = '44444444-4444-4444-8444-444444444444';
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: staffId,
      email: 'staff@gmail.com',
      role: 'APPRAISER_STAFF',
      isActive: true,
    });
    await expect(
      governanceService.updateUser(
        tenantId,
        { userId, role: 'SUPER_ADMIN' },
        staffId,
        { role: 'QC_MANAGER' },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_REQUIRED' } },
    });

    // 4. SUPER_ADMIN KHÔNG được vô hiệu hóa ROOT_ADMIN
    const rootTargetId = '55555555-5555-4555-8555-555555555555';
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: rootTargetId,
      email: 'root@gmail.com',
      role: 'ROOT_ADMIN',
      isActive: true,
    });
    await expect(
      governanceService.updateUser(
        tenantId,
        { userId, role: 'SUPER_ADMIN' },
        rootTargetId,
        { isActive: false },
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: { error: { code: 'ROOT_ADMIN_PROTECTED' } },
    });

    // 5. DIRECTOR / SUPER_ADMIN ĐƯỢC PHÉP vô hiệu hóa (isActive: false) nhân sự thường & tự thu hồi refresh token
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: staffId,
      email: 'staff@gmail.com',
      role: 'APPRAISER_STAFF',
      isActive: true,
    });
    mockPrisma.vnsgUser.update.mockResolvedValueOnce({
      id: staffId,
      email: 'staff@gmail.com',
      fullName: 'Phạm Đức Anh',
      role: 'APPRAISER_STAFF',
      isActive: false,
      mfaEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
    });
    const disabled = await governanceService.updateUser(
      tenantId,
      { userId, role: 'DIRECTOR' },
      staffId,
      { isActive: false },
    );
    expect(disabled.isActive).toBe(false);
    expect(mockPrisma.vnsgUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ refreshTokenFamilyHash: null }),
      }),
    );

    // 6. ROOT_ADMIN ĐƯỢC PHÉP đổi vai trò & chặn tự khóa bản thân
    mockPrisma.vnsgUser.findFirst.mockResolvedValueOnce({
      id: userId,
      email: 'root.self@gmail.com',
      role: 'ROOT_ADMIN',
      isActive: true,
    });
    await expect(
      governanceService.updateUser(
        tenantId,
        { userId, role: 'ROOT_ADMIN' },
        userId,
        { isActive: false },
      ),
    ).rejects.toMatchObject({
      status: 400,
      response: { error: { code: 'SELF_LOCKOUT_PREVENTED' } },
    });
  });
});
