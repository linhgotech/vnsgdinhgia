import crypto from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import type { VnsgUserRole } from '@valuos/shared-types';
import { VNSG_LEGAL_THRESHOLDS } from '@valuos/valuation-rules';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';
import { verifyTotpCode } from './totp.util';

export interface LoginInput {
  tenantCode: string;
  email: string;
  password: string;
  mfaTotpCode?: string;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: {
    id: string;
    tenantId: string;
    email: string;
    fullName: string;
    role: VnsgUserRole;
    mfaVerified: boolean;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  private sha256(value: string): string {
    return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
  }

  public async login(input: LoginInput): Promise<AuthTokenPair> {
    const tenant = await this.prisma.vnsgTenant.findUnique({
      where: { code: input.tenantCode },
    });
    if (!tenant || !tenant.isActive) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        'Thông tin doanh nghiệp hoặc tài khoản không hợp lệ.',
      );
    }

    const user = await this.prisma.vnsgUser.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email: input.email.toLowerCase() } },
    });
    if (!user || !user.isActive) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_INVALID_CREDENTIALS',
        'Thông tin đăng nhập không hợp lệ.',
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
    const mfaRequired = VNSG_LEGAL_THRESHOLDS.mandatory_mfa_roles.includes(role) || user.mfaEnabled;
    let mfaVerified = false;

    if (mfaRequired) {
      if (!user.mfaSecretEncrypted || !input.mfaTotpCode) {
        throw new VnsgDomainException(
          HttpStatus.UNAUTHORIZED,
          'MFA_TOTP_REQUIRED',
          `Vai trò ${role} bắt buộc xác thực MFA TOTP 6 số.`,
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

    return this.issueTokenPair({
      id: user.id,
      tenantId: tenant.id,
      email: user.email,
      fullName: user.fullName,
      role,
      mfaVerified,
    });
  }

  public async rotateRefreshToken(refreshToken: string): Promise<AuthTokenPair> {
    const env = getVnsgEnv();
    let payload: { userId: string; tenantId: string; family: string };
    try {
      payload = jwt.verify(refreshToken, env.VNSG_JWT_REFRESH_SECRET, {
        algorithms: ['HS256'],
      }) as {
        userId: string;
        tenantId: string;
        family: string;
      };
    } catch {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_INVALID',
        'Refresh Token không hợp lệ hoặc đã hết hạn.',
      );
    }

    const user = await this.prisma.vnsgUser.findUnique({ where: { id: payload.userId } });
    if (!user || !user.isActive) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_USER_INACTIVE',
        'Tài khoản đã bị vô hiệu hóa.',
      );
    }

    const presentedHash = this.sha256(refreshToken);
    if (!user.refreshTokenFamilyHash || user.refreshTokenFamilyHash !== presentedHash) {
      // Phát hiện Refresh Token Reuse -> thu hồi toàn bộ phiên lập tức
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

    return this.issueTokenPair({
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      fullName: user.fullName,
      role: user.role as VnsgUserRole,
      mfaVerified: user.mfaEnabled,
    });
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

  private async issueTokenPair(user: {
    id: string;
    tenantId: string;
    email: string;
    fullName: string;
    role: VnsgUserRole;
    mfaVerified: boolean;
  }): Promise<AuthTokenPair> {
    const env = getVnsgEnv();
    const expiresInSeconds = 900;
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
      { userId: user.id, tenantId: user.tenantId, family },
      env.VNSG_JWT_REFRESH_SECRET,
      { algorithm: 'HS256', expiresIn: '7d' },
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
      user,
    };
  }
}
