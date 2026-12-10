import crypto from 'node:crypto';
import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import {
  VNSG_TENANT_CODE_REGEX,
  type ChangeMyPasswordDto,
  type ForgotPasswordOtpDto,
  type LoginAuthDto,
  type RegisterGmailDto,
  type ResetPasswordWithOtpDto,
  type UpdateMyProfileDto,
  type VerifyOtpDto,
  type VnsgUserRole,
} from '@valuos/shared-types';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { GmailMailerService, type OtpMailDeliveryResult } from './gmail-mailer.service';
import { TaxCodeLookupService } from './tax-code-lookup.service';
import { AuthCaptchaService } from './auth-captcha.service';
import { generateBase32Secret, verifyTotpCode } from './totp.util';

export interface RolePermissionMatrix {
  canCreateCase: boolean;
  canVerifyChecklist: boolean;
  canWaiveChecklist: boolean;
  canSubmitFieldSurvey: boolean;
  canManageComparables: boolean;
  canEvaluateCalculation: boolean;
  canApproveQaTier2: boolean;
  canIssueCertificate: boolean;
  canManageLicensesAndConflicts: boolean;
  canManageOrgUsers: boolean;
  canManageAllOrganizations: boolean;
  canDeleteOrganizations: boolean;
  canManageRootSystem: boolean;
  canDisableUsersOnly: boolean;
  roleLabelVi: string;
  dashboardSubtitle: string;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  rememberMe: boolean;
  user: {
    id: string;
    tenantId: string;
    tenantCode: string;
    tenantName: string;
    tenantTaxCode?: string;
    email: string;
    fullName: string;
    role: VnsgUserRole;
    mfaEnabled: boolean;
    mfaVerified: boolean;
    permissions: RolePermissionMatrix;
  };
}

export function buildRolePermissions(role: VnsgUserRole): RolePermissionMatrix {
  const isRoot = role === 'ROOT_ADMIN';
  const isPlatformAdmin = isRoot || role === 'SUPER_ADMIN';
  const isOrgLeader = role === 'DIRECTOR' || role === 'DEPUTY_DIRECTOR';
  const labels: Record<VnsgUserRole, { label: string; subtitle: string }> = {
    ROOT_ADMIN: {
      label: 'Quản trị Tối cao (Root Admin)',
      subtitle: 'Quản trị tổng thể nền tảng: Thống kê Tổ chức, Nhóm Tài sản, Lưu lượng thực tế, Nhật ký người dùng & sức khỏe hệ thống.',
    },
    SUPER_ADMIN: {
      label: 'Quản trị viên Hệ thống',
      subtitle: 'Quản trị tổng thể nền tảng: Thống kê Tổ chức, Nhóm Tài sản, Lưu lượng truy cập thực tế và Nhật ký hoạt động người dùng.',
    },
    DIRECTOR: {
      label: 'Giám đốc Doanh nghiệp TĐG',
      subtitle: 'Điều hành tổ chức: Quản trị nhân sự, Phê duyệt & Ký số Chứng thư Tầng 3, Giám sát tiến độ SLA toàn bộ hồ sơ.',
    },
    DEPUTY_DIRECTOR: {
      label: 'Phó Giám đốc Doanh nghiệp TĐG',
      subtitle: 'Ban Giám đốc: Điều phối nhân sự tổ chức, Phê duyệt & Ký số Chứng thư theo phân quyền.',
    },
    LICENSED_APPRAISER: {
      label: 'Thẩm định viên về giá (Có thẻ BTC)',
      subtitle: 'Kiểm soát chuyên môn, Chốt giá Decimal và Đồng ký phát hành Chứng thư theo NĐ 78/2024.',
    },
    QC_MANAGER: {
      label: 'Trưởng phòng Kiểm soát Chất lượng (QA/QC)',
      subtitle: 'Soát xét Tầng 2 độc lập (SoD), rà soát sai số TSSS TT 31 và trả lại hồ sơ khi chưa đạt.',
    },
    APPRAISER_STAFF: {
      label: 'Chuyên viên Thẩm định & Khảo sát',
      subtitle: 'Thực hiện Checklist OCR, Khảo sát hiện trường PWA, TSSS GIS và Lập bảng tính No-Excel.',
    },
    CS_ADMIN: {
      label: 'Điều phối & Tiếp nhận Hồ sơ (CS)',
      subtitle: 'Tiếp nhận hồ sơ Stage 1 ≤ 30 phút, kiểm tra Xung đột lợi ích và đôn đốc bổ sung hồ sơ.',
    },
    CLIENT_BANK: {
      label: 'Đối tác Ngân hàng / Khách hàng',
      subtitle: 'Gửi yêu cầu thẩm định, bổ sung pháp lý, theo dõi tiến độ SLA và nhận Chứng thư QR.',
    },
  };

  return {
    canCreateCase: !isPlatformAdmin && (isOrgLeader || ['CLIENT_BANK', 'CS_ADMIN'].includes(role)),
    canVerifyChecklist:
      !isPlatformAdmin &&
      (isOrgLeader || ['CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER'].includes(role)),
    canWaiveChecklist: !isPlatformAdmin && isOrgLeader,
    canSubmitFieldSurvey:
      !isPlatformAdmin && (isOrgLeader || ['APPRAISER_STAFF', 'LICENSED_APPRAISER'].includes(role)),
    canManageComparables:
      !isPlatformAdmin &&
      (isOrgLeader || ['APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER'].includes(role)),
    canEvaluateCalculation:
      !isPlatformAdmin && (isOrgLeader || ['APPRAISER_STAFF', 'LICENSED_APPRAISER'].includes(role)),
    canApproveQaTier2:
      !isPlatformAdmin && (isOrgLeader || ['QC_MANAGER', 'LICENSED_APPRAISER'].includes(role)),
    canIssueCertificate: !isPlatformAdmin && (isOrgLeader || role === 'LICENSED_APPRAISER'),
    canManageLicensesAndConflicts:
      !isPlatformAdmin && (isOrgLeader || role === 'QC_MANAGER'),
    canManageOrgUsers: isRoot || isOrgLeader,
    canManageAllOrganizations: isPlatformAdmin,
    canDeleteOrganizations: isRoot,
    canManageRootSystem: isRoot,
    canDisableUsersOnly: !isRoot && (role === 'SUPER_ADMIN' || isOrgLeader),
    roleLabelVi: labels[role].label,
    dashboardSubtitle: labels[role].subtitle,
  };
}

@Injectable()
export class AuthService {
  private readonly mailer: GmailMailerService;
  private readonly taxLookup: TaxCodeLookupService;
  private readonly captcha: AuthCaptchaService;
  private readonly tenantVerifyHits = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    @Optional() mailer?: GmailMailerService,
    @Optional() taxLookup?: TaxCodeLookupService,
    @Optional() captcha?: AuthCaptchaService,
  ) {
    this.mailer = mailer ?? new GmailMailerService();
    this.taxLookup = taxLookup ?? new TaxCodeLookupService();
    this.captcha = captcha ?? new AuthCaptchaService();
  }

  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private hashOtp(email: string, otpCode: string, purpose: string): string {
    const env = getVnsgEnv();
    return crypto
      .createHmac('sha256', env.VNSG_JWT_SECRET)
      .update(`${email.toLowerCase()}:${purpose}:${otpCode}`, 'utf8')
      .digest('hex');
  }

  private timingSafeHexEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private async generateUniqueTenantCode(): Promise<string> {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const randomSegment = () => {
      const bytes = crypto.randomBytes(4);
      let out = '';
      for (const b of bytes) {
        out += chars[b % chars.length];
      }
      return out;
    };

    for (let attempt = 0; attempt < 15; attempt += 1) {
      const candidate = `DG-${randomSegment()}-${randomSegment()}`;
      const exists = await this.prisma.vnsgTenant.findUnique({ where: { code: candidate } });
      if (!exists) return candidate;
    }
    throw new VnsgDomainException(
      HttpStatus.INTERNAL_SERVER_ERROR,
      'TENANT_CODE_GENERATION_FAILED',
      'Không thể khởi tạo Mã tổ chức duy nhất. Vui lòng thử lại.',
    );
  }

  public async verifyTenantCode(rawCode: string, sourceIp = 'unknown') {
    const code = rawCode.trim().toUpperCase();
    if (!VNSG_TENANT_CODE_REGEX.test(code)) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'INVALID_TENANT_CODE_FORMAT',
        'Mã tổ chức không đúng cấu trúc quy định (VD: DG-XXXX-XXXX hoặc VNSG-DEFAULT).',
      );
    }

    const now = Date.now();
    const recent = (this.tenantVerifyHits.get(sourceIp) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 25) {
      throw new VnsgDomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TENANT_VERIFY_RATE_LIMITED',
        'Bạn kiểm tra Mã tổ chức quá nhanh. Vui lòng chờ 60 giây.',
      );
    }
    recent.push(now);
    this.tenantVerifyHits.set(sourceIp, recent);

    const tenant = await this.prisma.vnsgTenant.findUnique({ where: { code } });
    if (!tenant) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'TENANT_NOT_FOUND',
        `Không tìm thấy tổ chức với Mã "${code}". Vui lòng kiểm tra lại mã do Ban Giám đốc cung cấp.`,
      );
    }
    if (!tenant.isActive) {
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'TENANT_DISABLED',
        'Tổ chức này đang bị vô hiệu hóa. Vui lòng liên hệ Quản trị hệ thống.',
      );
    }

    return {
      verified: true,
      tenantCode: tenant.code,
      legalName: tenant.legalName,
      taxCode: tenant.taxCode,
    };
  }

  public async registerWithGmail(input: RegisterGmailDto, sourceIp = 'unknown'): Promise<AuthTokenPair> {
    const emailLower = input.email.trim().toLowerCase();
    const guardKey = sourceIp !== 'unknown' ? sourceIp : emailLower;
    this.captcha.assertAllowed('REGISTER', guardKey, input.captchaToken, input.captchaAnswer);

    const existingAny = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower },
    });
    if (existingAny) {
      const attempt = this.captcha.recordFailure('REGISTER', guardKey);
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'EMAIL_ALREADY_REGISTERED',
        'Địa chỉ Gmail này đã được đăng ký trong hệ thống ĐỊNH GIÁ Tự Động Toàn Trình.',
        undefined,
        { ...attempt },
      );
    }

    // Xác thực chữ ký kiểm tra mã số thuế từ masothue.com — chống giả mạo tên doanh nghiệp
    let verifiedTax: { taxCode: string; companyName: string };
    try {
      verifiedTax = this.taxLookup.verifyTokenOrThrow(
        input.taxVerificationToken,
        input.taxCode,
      );
    } catch (err) {
      const attempt = this.captcha.recordFailure('REGISTER', guardKey);
      if (err instanceof VnsgDomainException) {
        const resBody = err.getResponse() as { error?: { code?: string; message?: string } };
        throw new VnsgDomainException(
          err.getStatus(),
          resBody.error?.code ?? 'TAX_VERIFICATION_INVALID',
          resBody.error?.message ?? 'Mã số thuế chưa được xác thực hợp lệ.',
          undefined,
          { ...attempt },
        );
      }
      throw err;
    }

    const existingTax = await this.prisma.vnsgTenant.findUnique({
      where: { taxCode: verifiedTax.taxCode },
    });
    if (existingTax) {
      const attempt = this.captcha.recordFailure('REGISTER', guardKey);
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'TAX_CODE_ALREADY_REGISTERED',
        `Mã số thuế ${verifiedTax.taxCode} đã đăng ký tổ chức trên hệ thống. Nếu bạn là nhân sự, vui lòng liên hệ Giám đốc/Phó Giám đốc để được cấp tài khoản.`,
        undefined,
        { ...attempt },
      );
    }

    const uniqueTenantCode = await this.generateUniqueTenantCode();
    const tenant = await this.prisma.vnsgTenant.create({
      data: {
        code: uniqueTenantCode,
        legalName: verifiedTax.companyName,
        taxCode: verifiedTax.taxCode,
        mofCertificateNo: 'GCN-BTC-2026',
        planTier: 'TRIAL',
        trialCreditsRemaining: 10,
        isActive: true,
      },
    });

    const passwordHash = this.shield.crypto.hashPassword(input.password);
    const createdUser = await this.prisma.vnsgUser.create({
      data: {
        tenantId: tenant.id,
        email: emailLower,
        fullName: input.fullName.trim(),
        role: input.role,
        passwordHash,
        mfaEnabled: false,
        isActive: true,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId: tenant.id,
      entityType: 'ORGANIZATION',
      entityId: tenant.id,
      action: 'ORGANIZATION_REGISTERED',
      actorUserId: createdUser.id,
      payload: {
        tenantCode: tenant.code,
        legalName: tenant.legalName,
        taxCode: tenant.taxCode,
        ownerEmail: emailLower,
        ownerRole: createdUser.role,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId: tenant.id,
      entityType: 'USER_ACCOUNT',
      entityId: createdUser.id,
      action: 'USER_REGISTERED_GMAIL',
      actorUserId: createdUser.id,
      payload: {
        email: emailLower,
        role: createdUser.role,
        tenantCode: tenant.code,
      },
    });

    this.captcha.resetFailures('REGISTER', guardKey);

    return this.issueTokenPair(
      {
        id: createdUser.id,
        tenantId: tenant.id,
        tenantCode: tenant.code,
        tenantName: tenant.legalName,
        tenantTaxCode: tenant.taxCode,
        email: createdUser.email,
        fullName: createdUser.fullName,
        role: createdUser.role as VnsgUserRole,
        mfaEnabled: false,
        mfaVerified: false,
      },
      true,
    );
  }

  public async login(input: LoginAuthDto, sourceIp = 'unknown'): Promise<AuthTokenPair> {
    const emailLower = input.email.trim().toLowerCase();
    const guardKey = sourceIp !== 'unknown' ? sourceIp : emailLower;
    this.captcha.assertAllowed('LOGIN', guardKey, input.captchaToken, input.captchaAnswer);

    let tenant:
      | { id: string; code: string; legalName: string; taxCode: string; isActive: boolean }
      | null = null;
    let user:
      | {
          id: string;
          tenantId: string;
          email: string;
          fullName: string;
          role: string;
          passwordHash: string;
          mfaEnabled: boolean;
          mfaSecretEncrypted: string | null;
          isActive: boolean;
        }
      | null = null;

    if (input.tenantCode?.trim()) {
      const normalizedCode = input.tenantCode.trim().toUpperCase();
      tenant = await this.prisma.vnsgTenant.findUnique({
        where: { code: normalizedCode },
      });
      if (!tenant) {
        const attempt = this.captcha.recordFailure('LOGIN', guardKey);
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'TENANT_NOT_FOUND',
          'Mã tổ chức không tồn tại trong hệ thống.',
          undefined,
          { ...attempt },
        );
      }
      user = await this.prisma.vnsgUser.findUnique({
        where: { tenantId_email: { tenantId: tenant.id, email: emailLower } },
      });
    } else {
      // Tự động nhận diện Tổ chức từ tài khoản Gmail — người dùng không cần nhớ Mã tổ chức
      const found = await this.prisma.vnsgUser.findFirst({
        where: { email: emailLower },
        include: { tenant: true },
      });
      if (found) {
        user = found;
        tenant = found.tenant;
      }
    }

    if (!user || !tenant) {
      const attempt = this.captcha.recordFailure('LOGIN', guardKey);
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        attempt.lockSeconds > 0
          ? 'Email hoặc mật khẩu không chính xác. Bạn đã nhập sai quá 3 lần — hệ thống khóa 5 giây và yêu cầu xác thực Mã CAPTCHA.'
          : 'Email hoặc mật khẩu không chính xác.',
        undefined,
        { ...attempt },
      );
    }

    if (!tenant.isActive) {
      const attempt = this.captcha.recordFailure('LOGIN', guardKey);
      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'TENANT_DISABLED',
        'Tổ chức của bạn đang bị vô hiệu hóa. Vui lòng liên hệ Quản trị hệ thống.',
        undefined,
        { ...attempt },
      );
    }

    if (!user.isActive) {
      const attempt = this.captcha.recordFailure('LOGIN', guardKey);
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_ACCOUNT_DISABLED',
        'Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ Ban Giám đốc hoặc Quản trị hệ thống.',
        undefined,
        { ...attempt },
      );
    }

    const passwordOk = this.shield.crypto.verifyPassword(input.password, user.passwordHash);
    if (!passwordOk) {
      const attempt = this.captcha.recordFailure('LOGIN', guardKey);
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        attempt.lockSeconds > 0
          ? 'Mật khẩu không chính xác. Bạn đã nhập sai quá 3 lần — hệ thống khóa 5 giây và yêu cầu xác thực Mã CAPTCHA.'
          : 'Mật khẩu không chính xác.',
        undefined,
        { ...attempt },
      );
    }

    const role = user.role as VnsgUserRole;
    let mfaVerified = false;

    if (user.mfaEnabled && user.mfaSecretEncrypted) {
      if (!input.mfaTotpCode) {
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'MFA_TOTP_REQUIRED',
          `Tài khoản ${role} đã kích hoạt MFA TOTP — vui lòng nhập mã 6 số từ ứng dụng Authenticator.`,
        );
      }
      const decryptedSecret = this.shield.crypto.decryptField(
        user.mfaSecretEncrypted,
        tenant.id,
        'user:mfa_secret',
      );
      const totpOk = verifyTotpCode(decryptedSecret, input.mfaTotpCode);
      if (!totpOk) {
        const attempt = this.captcha.recordFailure('LOGIN', guardKey);
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'MFA_TOTP_INVALID',
          'Mã xác thực MFA TOTP không hợp lệ hoặc đã hết hạn.',
          undefined,
          { ...attempt },
        );
      }
      mfaVerified = true;
    }

    this.captcha.resetFailures('LOGIN', guardKey);

    await this.shield.appendAuditRecord({
      tenantId: tenant.id,
      entityType: 'USER_ACCOUNT',
      entityId: user.id,
      action: 'USER_LOGIN_SUCCESS',
      actorUserId: user.id,
      payload: {
        email: user.email,
        role,
        tenantCode: tenant.code,
      },
    });

    return this.issueTokenPair(
      {
        id: user.id,
        tenantId: tenant.id,
        tenantCode: tenant.code,
        tenantName: tenant.legalName,
        tenantTaxCode: tenant.taxCode,
        email: user.email,
        fullName: user.fullName,
        role,
        mfaEnabled: user.mfaEnabled,
        mfaVerified,
      },
      Boolean(input.rememberMe),
    );
  }

  public async requestPasswordResetOtp(
    input: ForgotPasswordOtpDto,
    sourceIp?: string,
  ): Promise<{
    sent: boolean;
    expiresInSeconds: number;
    delivery: OtpMailDeliveryResult;
    message: string;
  }> {
    const emailLower = input.email.trim().toLowerCase();
    const guardKey = sourceIp && sourceIp !== 'unknown' ? sourceIp : emailLower;
    this.captcha.assertAllowed('FORGOT_OTP', guardKey, input.captchaToken, input.captchaAnswer);

    const user = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower, isActive: true },
    });

    const expiresMinutes = 5;
    if (!user) {
      const attempt = this.captcha.recordFailure('FORGOT_OTP', guardKey);
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'GMAIL_ACCOUNT_NOT_FOUND',
        attempt.lockSeconds > 0
          ? 'Không tìm thấy tài khoản Gmail này. Bạn đã nhập sai quá 3 lần — hệ thống khóa 5 giây và yêu cầu xác thực Mã CAPTCHA.'
          : 'Không tìm thấy tài khoản nào đăng ký với địa chỉ Gmail này.',
        undefined,
        { ...attempt },
      );
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpHash = this.hashOtp(emailLower, otpCode, 'RESET_PASSWORD');
    const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);

    await this.prisma.vnsgAuthOtp.updateMany({
      where: { email: emailLower, purpose: 'RESET_PASSWORD', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    await this.prisma.vnsgAuthOtp.create({
      data: {
        email: emailLower,
        purpose: 'RESET_PASSWORD',
        otpHash,
        attempts: 0,
        maxAttempts: 5,
        expiresAt,
        requestIp: sourceIp ?? null,
      },
    });

    let delivery: OtpMailDeliveryResult;
    try {
      delivery = await this.mailer.sendOtpEmail({
        toEmail: emailLower,
        otpCode,
        purpose: 'RESET_PASSWORD',
        expiresMinutes,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP_SEND_ERROR';
      let userFriendlyMessage =
        'Không thể gửi email OTP tới Gmail. Vui lòng kiểm tra cấu hình kênh gửi mail trên Render (RESEND / BREVO / GMAIL) và thử lại.';
      let errCode = 'OTP_EMAIL_DELIVERY_FAILED';

      if (msg === 'GMAIL_SMTP_NOT_CONFIGURED') {
        errCode = 'GMAIL_SMTP_NOT_CONFIGURED';
        userFriendlyMessage =
          'Máy chủ Render chưa cấu hình kênh gửi email OTP (RESEND_API_KEY / BREVO_API_KEY / GMAIL_WEBHOOK_URL).';
      } else if (/RESEND_API_FAILED_401|api key is invalid|invalid api key/i.test(msg)) {
        userFriendlyMessage =
          'Resend từ chối API Key (401). Hãy kiểm tra lại biến RESEND_API_KEY trên Render (phải bắt đầu bằng re_..., không dư khoảng trắng và có quyền Sending access).';
      } else if (/only send testing emails to your own email address/i.test(msg)) {
        userFriendlyMessage =
          'Resend đang ở chế độ Sandbox (onboarding@resend.dev) chỉ gửi được tới chính email chủ tài khoản Resend. Hãy xác thực tên miền (Verified) trên resend.com/domains và đặt RESEND_FROM_EMAIL=no-reply@lamthutuc.vn trên Render.';
      } else if (/domain is not verified|RESEND_API_FAILED_403/i.test(msg)) {
        userFriendlyMessage =
          'Resend báo lỗi 403: Tên miền trong RESEND_FROM_EMAIL chưa hoàn tất xác thực DNS (Verified) trên resend.com/domains hoặc API Key bị giới hạn tên miền. Hãy kiểm tra trạng thái Verified tại resend.com/domains.';
      } else if (/RESEND_FROM_INVALID|RESEND_API_FAILED_422/i.test(msg)) {
        userFriendlyMessage =
          'Resend báo lỗi 422: Địa chỉ người gửi RESEND_FROM_EMAIL sai định dạng. Hãy đặt gọn dạng email thuần (VD: no-reply@lamthutuc.vn) trên Render rồi Save Changes.';
      } else if (/RESEND_API_FAILED_429|BREVO_API_FAILED_429/i.test(msg)) {
        userFriendlyMessage =
          'Dịch vụ gửi email tạm đạt giới hạn lượt gửi (429). Vui lòng chờ 30 giây và thử lại.';
      } else if (/SMTP_TIMEOUT|ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH/i.test(msg)) {
        userFriendlyMessage =
          'Cổng SMTP bị chặn từ máy chủ Render. Khuyến nghị dùng kênh HTTPS cổng 443 (RESEND_API_KEY, BREVO_API_KEY hoặc GMAIL_WEBHOOK_URL) trên Render.';
      }

      throw new VnsgDomainException(
        HttpStatus.SERVICE_UNAVAILABLE,
        errCode,
        userFriendlyMessage,
      );
    }

    await this.shield
      .recordSecurityEvent({
        tenantId: user.tenantId,
        eventType: 'PASSWORD_RESET_OTP_ISSUED',
        severity: 'LOW',
        riskScore: 15,
        sourceIp: sourceIp ?? null,
        actorUserId: user.id,
        details: { channel: delivery.channel, maskedRecipient: delivery.maskedRecipient },
      })
      .catch(() => undefined);

    return {
      sent: true,
      expiresInSeconds: expiresMinutes * 60,
      delivery,
      message:
        delivery.channel === 'DEV_PREVIEW'
          ? `Môi trường kiểm thử chưa nạp SMTP: Mã OTP xem trước là ${delivery.devOtpCode}.`
          : `Mã OTP 6 số đã được gửi tới Gmail ${delivery.maskedRecipient} (hiệu lực ${expiresMinutes} phút).`,
    };
  }

  public async verifyOtpCode(input: VerifyOtpDto): Promise<{ valid: boolean; expiresAtIso: string }> {
    const emailLower = input.email.trim().toLowerCase();
    const record = await this.prisma.vnsgAuthOtp.findFirst({
      where: {
        email: emailLower,
        purpose: input.purpose,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt < new Date()) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'OTP_EXPIRED_OR_NOT_FOUND',
        'Mã OTP không tồn tại hoặc đã hết hạn (5 phút). Vui lòng yêu cầu gửi lại mã mới.',
      );
    }

    if (record.attempts >= record.maxAttempts) {
      throw new VnsgDomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'OTP_MAX_ATTEMPTS_EXCEEDED',
        'Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu gửi mã OTP mới.',
      );
    }

    const expectedHash = this.hashOtp(emailLower, input.otpCode, input.purpose);
    if (!this.timingSafeHexEqual(expectedHash, record.otpHash)) {
      await this.prisma.vnsgAuthOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'OTP_INVALID',
        `Mã OTP không chính xác (còn ${Math.max(0, record.maxAttempts - record.attempts - 1)} lần thử).`,
      );
    }

    return {
      valid: true,
      expiresAtIso: record.expiresAt.toISOString(),
    };
  }

  public async resetPasswordWithOtp(
    input: ResetPasswordWithOtpDto,
    sourceIp?: string,
  ): Promise<{ reset: boolean; message: string }> {
    const emailLower = input.email.trim().toLowerCase();
    const guardKey = sourceIp && sourceIp !== 'unknown' ? sourceIp : emailLower;
    this.captcha.assertAllowed('FORGOT_OTP', guardKey, input.captchaToken, input.captchaAnswer);

    try {
      await this.verifyOtpCode({
        email: emailLower,
        otpCode: input.otpCode,
        purpose: 'RESET_PASSWORD',
      });
    } catch (err) {
      const attempt = this.captcha.recordFailure('FORGOT_OTP', guardKey);
      if (err instanceof VnsgDomainException) {
        const resBody = err.getResponse() as { error?: { code?: string; message?: string } };
        throw new VnsgDomainException(
          err.getStatus(),
          resBody.error?.code ?? 'OTP_INVALID',
          attempt.lockSeconds > 0
            ? `${resBody.error?.message ?? 'Mã OTP không chính xác.'} Đã nhập sai quá 3 lần — hệ thống khóa 5 giây và yêu cầu xác thực Mã CAPTCHA.`
            : (resBody.error?.message ?? 'Mã OTP không chính xác.'),
          undefined,
          { ...attempt },
        );
      }
      throw err;
    }

    const user = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower, isActive: true },
    });
    if (!user) {
      const attempt = this.captcha.recordFailure('FORGOT_OTP', guardKey);
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'GMAIL_ACCOUNT_NOT_FOUND',
        'Không tìm thấy tài khoản Gmail hợp lệ.',
        undefined,
        { ...attempt },
      );
    }

    const newHash = this.shield.crypto.hashPassword(input.newPassword);
    await this.prisma.vnsgUser.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        refreshTokenFamilyHash: null,
      },
    });

    await this.prisma.vnsgAuthOtp.updateMany({
      where: { email: emailLower, purpose: 'RESET_PASSWORD', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    this.captcha.resetFailures('FORGOT_OTP', guardKey);

    await this.shield.appendAuditRecord({
      tenantId: user.tenantId,
      entityType: 'USER_ACCOUNT',
      entityId: user.id,
      action: 'PASSWORD_RESET_BY_GMAIL_OTP',
      actorUserId: user.id,
      payload: { email: emailLower, sourceIp: sourceIp ?? null },
    });

    return {
      reset: true,
      message: 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.',
    };
  }

  public async setupMfa(tenantId: string, userId: string) {
    const user = await this.prisma.vnsgUser.findFirst({
      where: { id: userId, tenantId, isActive: true },
    });
    if (!user) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
    }
    const secret = generateBase32Secret();
    const encrypted = this.shield.crypto.encryptField(secret, tenantId, 'user:mfa_secret');
    await this.prisma.vnsgUser.update({
      where: { id: user.id },
      data: { mfaSecretEncrypted: encrypted },
    });
    const issuer = encodeURIComponent('ĐỊNH GIÁ Toàn Trình');
    const account = encodeURIComponent(user.email);
    return {
      secretBase32: secret,
      otpauthUri: `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}`,
    };
  }

  public async enableMfa(tenantId: string, userId: string, totpCode: string) {
    const ok = await this.verifyUserMfa(tenantId, userId, totpCode);
    if (!ok) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'MFA_TOTP_INVALID',
        'Mã OTP 6 số từ Authenticator không khớp. Vui lòng thử lại.',
      );
    }
    await this.prisma.vnsgUser.update({
      where: { id: userId },
      data: { mfaEnabled: true },
    });
    return { mfaEnabled: true };
  }

  public async logout(userId?: string): Promise<void> {
    if (!userId) return;
    await this.prisma.vnsgUser
      .update({
        where: { id: userId },
        data: { refreshTokenFamilyHash: null },
      })
      .catch(() => undefined);
  }

  public async getProfile(tenantId: string, userId: string) {
    const user = await this.prisma.vnsgUser.findFirst({
      where: { id: userId, tenantId, isActive: true },
      include: {
        tenant: true,
        appraiserLicenses: { orderBy: { validTo: 'desc' } },
      },
    });
    if (!user) {
      throw new VnsgDomainException(HttpStatus.UNAUTHORIZED, 'USER_NOT_FOUND', 'Phiên đăng nhập không hợp lệ.');
    }
    const role = user.role as VnsgUserRole;
    const isPlatformAdmin = role === 'ROOT_ADMIN' || role === 'SUPER_ADMIN';
    return {
      id: user.id,
      tenantId: user.tenantId,
      tenantCode: isPlatformAdmin ? 'SYSTEM-GOV' : user.tenant.code,
      tenantName: isPlatformAdmin ? 'Quản trị Tổng thể Hệ thống' : user.tenant.legalName,
      tenantTaxCode: isPlatformAdmin ? undefined : user.tenant.taxCode,
      email: user.email,
      fullName: user.fullName,
      role,
      mfaEnabled: user.mfaEnabled,
      mfaVerified: user.mfaEnabled,
      permissions: buildRolePermissions(role),
      licenses: user.appraiserLicenses,
    };
  }

  public async updateMyProfile(tenantId: string, userId: string, dto: UpdateMyProfileDto) {
    const existing = await this.prisma.vnsgUser.findFirst({
      where: { id: userId, tenantId, isActive: true },
      include: { tenant: true },
    });
    if (!existing) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
    }

    const updated = await this.prisma.vnsgUser.update({
      where: { id: existing.id },
      data: { fullName: dto.fullName.trim() },
      include: { tenant: true },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'USER_ACCOUNT',
      entityId: updated.id,
      action: 'USER_PROFILE_UPDATED',
      actorUserId: userId,
      payload: {
        previousFullName: existing.fullName,
        newFullName: updated.fullName,
      },
    });

    const role = updated.role as VnsgUserRole;
    return {
      id: updated.id,
      tenantId: updated.tenantId,
      tenantCode: updated.tenant.code,
      tenantName: updated.tenant.legalName,
      tenantTaxCode: updated.tenant.taxCode,
      email: updated.email,
      fullName: updated.fullName,
      role,
      mfaEnabled: updated.mfaEnabled,
      mfaVerified: updated.mfaEnabled,
      permissions: buildRolePermissions(role),
    };
  }

  public async changeMyPassword(tenantId: string, userId: string, dto: ChangeMyPasswordDto) {
    const user = await this.prisma.vnsgUser.findFirst({
      where: { id: userId, tenantId, isActive: true },
    });
    if (!user) {
      throw new VnsgDomainException(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản.');
    }

    const currentOk = this.shield.crypto.verifyPassword(dto.currentPassword, user.passwordHash);
    if (!currentOk) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'CURRENT_PASSWORD_INVALID',
        'Mật khẩu hiện tại không chính xác.',
      );
    }

    const nextHash = this.shield.crypto.hashPassword(dto.newPassword);
    await this.prisma.vnsgUser.update({
      where: { id: user.id },
      data: {
        passwordHash: nextHash,
        refreshTokenFamilyHash: null,
      },
    });

    await this.shield.appendAuditRecord({
      tenantId,
      entityType: 'USER_ACCOUNT',
      entityId: user.id,
      action: 'USER_PASSWORD_CHANGED',
      actorUserId: userId,
      payload: { email: user.email },
    });

    return {
      changed: true,
      message: 'Đổi mật khẩu thành công! Phiên làm việc đã được bảo vệ bằng mật khẩu mới.',
    };
  }

  public async rotateRefreshToken(refreshToken: string): Promise<AuthTokenPair> {
    const env = getVnsgEnv();
    let payload: { userId: string; tenantId: string; family: string; rememberMe?: boolean };
    try {
      payload = jwt.verify(refreshToken, env.VNSG_JWT_REFRESH_SECRET, {
        algorithms: ['HS256'],
      }) as {
        userId: string;
        tenantId: string;
        family: string;
        rememberMe?: boolean;
      };
    } catch {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_INVALID',
        'Refresh Token không hợp lệ hoặc đã hết hạn.',
      );
    }

    const user = await this.prisma.vnsgUser.findUnique({
      where: { id: payload.userId },
      include: { tenant: true },
    });
    if (!user || !user.isActive || !user.tenant?.isActive) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_USER_INACTIVE',
        'Tài khoản đã bị vô hiệu hóa.',
      );
    }

    const presentedHash = this.sha256(refreshToken);
    if (!user.refreshTokenFamilyHash || user.refreshTokenFamilyHash !== presentedHash) {
      await this.prisma.vnsgUser.update({
        where: { id: user.id },
        data: { refreshTokenFamilyHash: null },
      });
      await this.shield.recordSecurityEvent({
        tenantId: user.tenantId,
        eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
        severity: 'CRITICAL',
        riskScore: 95,
        actorUserId: user.id,
        details: { family: payload.family },
      });
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSE_DETECTED',
        'Phát hiện tái sử dụng Refresh Token. Toàn bộ phiên đã bị thu hồi.',
      );
    }

    return this.issueTokenPair(
      {
        id: user.id,
        tenantId: user.tenantId,
        tenantCode: user.tenant.code,
        tenantName: user.tenant.legalName,
        tenantTaxCode: user.tenant.taxCode,
        email: user.email,
        fullName: user.fullName,
        role: user.role as VnsgUserRole,
        mfaEnabled: user.mfaEnabled,
        mfaVerified: user.mfaEnabled,
      },
      Boolean(payload.rememberMe),
    );
  }

  public async verifyUserMfa(
    tenantId: string,
    userId: string,
    totpCode?: string,
  ): Promise<boolean> {
    if (!totpCode) return false;
    const user = await this.prisma.vnsgUser.findFirst({
      where: { id: userId, tenantId, isActive: true },
    });
    if (!user || !user.mfaSecretEncrypted) {
      return false;
    }
    const secret = this.shield.crypto.decryptField(
      user.mfaSecretEncrypted,
      tenantId,
      'user:mfa_secret',
    );
    return verifyTotpCode(secret, totpCode);
  }

  private async issueTokenPair(
    user: {
      id: string;
      tenantId: string;
      tenantCode: string;
      tenantName: string;
      tenantTaxCode?: string;
      email: string;
      fullName: string;
      role: VnsgUserRole;
      mfaEnabled: boolean;
      mfaVerified: boolean;
    },
    rememberMe: boolean,
  ): Promise<AuthTokenPair> {
    const env = getVnsgEnv();
    const expiresInSeconds = rememberMe ? 3600 : 1800;
    const accessToken = jwt.sign(
      {
        userId: user.id,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
        mfaVerified: user.mfaVerified,
      },
      env.VNSG_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: expiresInSeconds },
    );

    const family = crypto.randomUUID();
    const refreshToken = jwt.sign(
      { userId: user.id, tenantId: user.tenantId, family, rememberMe },
      env.VNSG_JWT_REFRESH_SECRET,
      { algorithm: 'HS256', expiresIn: rememberMe ? '30d' : '1d' },
    );

    await this.prisma.vnsgUser.update({
      where: { id: user.id },
      data: {
        refreshTokenFamilyHash: this.sha256(refreshToken),
        lastLoginAt: new Date(),
      },
    });

    const isPlatformAdmin = user.role === 'ROOT_ADMIN' || user.role === 'SUPER_ADMIN';
    return {
      accessToken,
      refreshToken,
      expiresInSeconds,
      rememberMe,
      user: {
        ...user,
        tenantCode: isPlatformAdmin ? 'SYSTEM-GOV' : user.tenantCode,
        tenantName: isPlatformAdmin ? 'Quản trị Tổng thể Hệ thống' : user.tenantName,
        tenantTaxCode: isPlatformAdmin ? undefined : user.tenantTaxCode,
        permissions: buildRolePermissions(user.role),
      },
    };
  }
}
