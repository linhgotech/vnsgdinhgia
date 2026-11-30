import crypto from 'node:crypto';
import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import type {
  ForgotPasswordOtpDto,
  LoginAuthDto,
  RegisterGmailDto,
  ResetPasswordWithOtpDto,
  VerifyOtpDto,
  VnsgUserRole,
} from '@valuos/shared-types';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { GmailMailerService, type OtpMailDeliveryResult } from './gmail-mailer.service';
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
  const isSuper = isRoot || role === 'SUPER_ADMIN';
  const labels: Record<VnsgUserRole, { label: string; subtitle: string }> = {
    ROOT_ADMIN: {
      label: 'Quản trị Tối cao (Root Admin)',
      subtitle: 'Toàn quyền cao nhất: Thêm/Sửa/Xóa/Vô hiệu hóa Phân hệ, Nhật ký Audit Log, Kiến trúc Lõi & Quản trị User toàn hệ thống.',
    },
    SUPER_ADMIN: {
      label: 'Quản trị Hệ thống Cấp cao',
      subtitle: 'Giám sát vận hành đa tổ chức, bảo mật và chỉ có quyền vô hiệu hóa tài khoản.',
    },
    DIRECTOR: {
      label: 'Giám đốc Doanh nghiệp TĐG',
      subtitle: 'Phê duyệt Tầng 3, Ký số Chứng thư, Miễn trừ có điều kiện & Giám sát SLA toàn công ty.',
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
    canCreateCase: isSuper || ['CLIENT_BANK', 'CS_ADMIN', 'DIRECTOR'].includes(role),
    canVerifyChecklist:
      isSuper || ['CS_ADMIN', 'APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canWaiveChecklist: isSuper || role === 'DIRECTOR',
    canSubmitFieldSurvey: isSuper || ['APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canManageComparables: isSuper || ['APPRAISER_STAFF', 'QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canEvaluateCalculation: isSuper || ['APPRAISER_STAFF', 'LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canApproveQaTier2: isSuper || ['QC_MANAGER', 'LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canIssueCertificate: isSuper || ['LICENSED_APPRAISER', 'DIRECTOR'].includes(role),
    canManageLicensesAndConflicts: isSuper || ['DIRECTOR', 'QC_MANAGER'].includes(role),
    canManageRootSystem: isRoot,
    canDisableUsersOnly: !isRoot && (role === 'SUPER_ADMIN' || role === 'DIRECTOR'),
    roleLabelVi: labels[role].label,
    dashboardSubtitle: labels[role].subtitle,
  };
}

@Injectable()
export class AuthService {
  private readonly mailer: GmailMailerService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
    @Optional() mailer?: GmailMailerService,
  ) {
    this.mailer = mailer ?? new GmailMailerService();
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

  public async registerWithGmail(input: RegisterGmailDto): Promise<AuthTokenPair> {
    const emailLower = input.email.trim().toLowerCase();
    const existingAny = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower },
    });
    if (existingAny) {
      throw new VnsgDomainException(
        HttpStatus.CONFLICT,
        'EMAIL_ALREADY_REGISTERED',
        'Địa chỉ Gmail này đã được đăng ký trong hệ thống ĐỊNH GIÁ Toàn Trình.',
      );
    }

    const requestedCode = (input.tenantCode ?? 'VNSG-DEFAULT').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    let tenant = await this.prisma.vnsgTenant.findUnique({ where: { code: requestedCode } });

    if (!tenant) {
      const normalizedTax =
        input.taxCode?.trim() ||
        `03${String(crypto.randomInt(10_000_000, 99_999_999))}`;
      const existingTax = await this.prisma.vnsgTenant.findUnique({ where: { taxCode: normalizedTax } });
      if (existingTax) {
        tenant = existingTax;
      } else {
        tenant = await this.prisma.vnsgTenant.create({
          data: {
            code: requestedCode,
            legalName: input.companyName?.trim() || 'Tổ chức Thẩm định giá ĐỊNH GIÁ Toàn Trình',
            taxCode: normalizedTax,
            mofCertificateNo: 'GCN-BTC-2026',
            planTier: 'TRIAL',
            trialCreditsRemaining: 10,
            isActive: true,
          },
        });
      }
    }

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

    return this.issueTokenPair(
      {
        id: createdUser.id,
        tenantId: tenant.id,
        tenantCode: tenant.code,
        tenantName: tenant.legalName,
        email: createdUser.email,
        fullName: createdUser.fullName,
        role: createdUser.role as VnsgUserRole,
        mfaEnabled: false,
        mfaVerified: false,
      },
      true,
    );
  }

  public async login(input: LoginAuthDto): Promise<AuthTokenPair> {
    const emailLower = input.email.trim().toLowerCase();
    let user: {
      id: string;
      tenantId: string;
      email: string;
      fullName: string;
      role: string;
      passwordHash: string;
      mfaSecretEncrypted: string | null;
      mfaEnabled: boolean;
      isActive: boolean;
      tenant?: { id: string; code: string; legalName: string; isActive: boolean };
    } | null = null;
    let tenant: { id: string; code: string; legalName: string; isActive: boolean } | null = null;

    if (input.tenantCode) {
      tenant = await this.prisma.vnsgTenant.findUnique({
        where: { code: input.tenantCode.trim().toUpperCase() },
      });
      if (!tenant || !tenant.isActive) {
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'AUTH_INVALID_CREDENTIALS',
          'Mã doanh nghiệp hoặc tài khoản không hợp lệ.',
        );
      }
      user = await this.prisma.vnsgUser.findUnique({
        where: { tenantId_email: { tenantId: tenant.id, email: emailLower } },
      });
    } else {
      const found = await this.prisma.vnsgUser.findFirst({
        where: { email: emailLower, isActive: true },
        include: { tenant: true },
        orderBy: { createdAt: 'asc' },
      });
      if (found && found.tenant?.isActive) {
        user = found;
        tenant = found.tenant;
      }
    }

    if (!user || !tenant || !user.isActive) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        'Email hoặc mật khẩu không chính xác.',
      );
    }

    const passwordOk = this.shield.crypto.verifyPassword(input.password, user.passwordHash);
    if (!passwordOk) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        'Mật khẩu không chính xác.',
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
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'MFA_TOTP_INVALID',
          'Mã xác thực MFA TOTP không hợp lệ hoặc đã hết hạn.',
        );
      }
      mfaVerified = true;
    }

    return this.issueTokenPair(
      {
        id: user.id,
        tenantId: tenant.id,
        tenantCode: tenant.code,
        tenantName: tenant.legalName,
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
    const user = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower, isActive: true },
    });

    const expiresMinutes = 5;
    if (!user) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'GMAIL_ACCOUNT_NOT_FOUND',
        'Không tìm thấy tài khoản nào đăng ký với địa chỉ Gmail này.',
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
      throw new VnsgDomainException(
        HttpStatus.SERVICE_UNAVAILABLE,
        msg === 'GMAIL_SMTP_NOT_CONFIGURED' ? 'GMAIL_SMTP_NOT_CONFIGURED' : 'OTP_EMAIL_DELIVERY_FAILED',
        msg === 'GMAIL_SMTP_NOT_CONFIGURED'
          ? 'Máy chủ chưa cấu hình Gmail SMTP (SMTP_USER & SMTP_PASS App Password) trên Render.'
          : 'Không thể gửi email OTP tới Gmail. Vui lòng kiểm tra cấu hình SMTP và thử lại.',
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
    await this.verifyOtpCode({
      email: emailLower,
      otpCode: input.otpCode,
      purpose: 'RESET_PASSWORD',
    });

    const user = await this.prisma.vnsgUser.findFirst({
      where: { email: emailLower, isActive: true },
    });
    if (!user) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'GMAIL_ACCOUNT_NOT_FOUND',
        'Không tìm thấy tài khoản Gmail hợp lệ.',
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
    return {
      id: user.id,
      tenantId: user.tenantId,
      tenantCode: user.tenant.code,
      tenantName: user.tenant.legalName,
      email: user.email,
      fullName: user.fullName,
      role,
      mfaEnabled: user.mfaEnabled,
      mfaVerified: user.mfaEnabled,
      permissions: buildRolePermissions(role),
      licenses: user.appraiserLicenses,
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

    return {
      accessToken,
      refreshToken,
      expiresInSeconds,
      rememberMe,
      user: {
        ...user,
        permissions: buildRolePermissions(user.role),
      },
    };
  }
}
