import { Body, Controller, Get, HttpStatus, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  ChangeMyPasswordSchema,
  ForgotPasswordOtpSchema,
  LoginAuthSchema,
  RegisterGmailSchema,
  ResetPasswordWithOtpSchema,
  UpdateMyProfileSchema,
  VerifyOtpSchema,
} from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import {
  VnsgJwtAuthGuard,
  VnsgRoles,
  VnsgRolesGuard,
  type VnsgAuthenticatedRequest,
} from './auth.guards';
import { AuthService } from './auth.service';
import { GmailMailerService } from './gmail-mailer.service';
import { TaxCodeLookupService } from './tax-code-lookup.service';
import { AuthCaptchaService } from './auth-captcha.service';

const RefreshSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

const EnableMfaSchema = z.object({
  totpCode: z.string().regex(/^\d{6}$/, 'Mã TOTP bắt buộc đúng 6 chữ số.'),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly mailer: GmailMailerService,
    private readonly taxLookup: TaxCodeLookupService,
    private readonly captchaService: AuthCaptchaService,
  ) {}

  @Get('mail-health')
  @UseGuards(VnsgJwtAuthGuard, VnsgRolesGuard)
  @VnsgRoles('ROOT_ADMIN', 'SUPER_ADMIN', 'DIRECTOR')
  public getMailChannelHealth() {
    return buildSuccessEnvelope(this.mailer.getDiagnostics());
  }

  @Get('captcha')
  public getCaptchaChallenge() {
    return buildSuccessEnvelope(this.captchaService.generateChallenge());
  }

  @Get('lookup-tax-code')
  public async lookupTaxCode(@Req() req: Request, @Query('taxCode') taxCode = '') {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const result = await this.taxLookup.lookupTaxCode(taxCode, ip);
    return buildSuccessEnvelope(result);
  }

  @Get('verify-tenant')
  public async verifyTenant(@Req() req: Request, @Query('tenantCode') tenantCode = '') {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const result = await this.authService.verifyTenantCode(tenantCode, ip);
    return buildSuccessEnvelope(result);
  }

  private setSessionCookies(res: Response, refreshToken: string, rememberMe: boolean): void {
    const isProd = process.env.NODE_ENV === 'production';
    const maxAgeMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const sameSite: 'none' | 'lax' = isProd ? 'none' : 'lax';

    res.cookie('vnsg_refresh_token', refreshToken, {
      httpOnly: true,
      sameSite,
      secure: isProd,
      maxAge: maxAgeMs,
      path: '/api/v1/auth',
    });
    res.cookie('vnsg_session', '1', {
      httpOnly: true,
      sameSite,
      secure: isProd,
      maxAge: maxAgeMs,
      path: '/',
    });
  }

  private clearSessionCookies(res: Response): void {
    const isProd = process.env.NODE_ENV === 'production';
    const sameSite: 'none' | 'lax' = isProd ? 'none' : 'lax';
    res.clearCookie('vnsg_refresh_token', { httpOnly: true, sameSite, secure: isProd, path: '/api/v1/auth' });
    res.clearCookie('vnsg_session', { httpOnly: true, sameSite, secure: isProd, path: '/' });
  }

  @Post('register')
  public async register(
    @Req() req: Request,
    @Body() rawBody: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const parsed = RegisterGmailSchema.safeParse(rawBody);
    if (!parsed.success) {
      const attempt = this.captchaService.recordFailure('REGISTER', ip);
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin đăng ký Gmail không hợp lệ.',
        undefined,
        { issues: parsed.error.issues, ...attempt },
      );
    }

    const pair = await this.authService.registerWithGmail(parsed.data, ip);
    this.setSessionCookies(res, pair.refreshToken, pair.rememberMe);

    return buildSuccessEnvelope({
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      rememberMe: pair.rememberMe,
      user: pair.user,
    });
  }

  @Post('login')
  public async login(
    @Req() req: Request,
    @Body() rawBody: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const parsed = LoginAuthSchema.safeParse(rawBody);
    if (!parsed.success) {
      const attempt = this.captchaService.recordFailure('LOGIN', ip);
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Dữ liệu đăng nhập không hợp lệ.',
        undefined,
        { issues: parsed.error.issues, ...attempt },
      );
    }

    const pair = await this.authService.login(parsed.data, ip);
    this.setSessionCookies(res, pair.refreshToken, pair.rememberMe);

    return buildSuccessEnvelope({
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      rememberMe: pair.rememberMe,
      user: pair.user,
    });
  }

  @Post('forgot-password')
  public async forgotPassword(@Req() req: Request, @Body() rawBody: unknown) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const parsed = ForgotPasswordOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      const attempt = this.captchaService.recordFailure('FORGOT_OTP', ip);
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Vui lòng nhập đúng địa chỉ Gmail (@gmail.com).',
        undefined,
        { issues: parsed.error.issues, ...attempt },
      );
    }
    const result = await this.authService.requestPasswordResetOtp(parsed.data, ip);
    return buildSuccessEnvelope(result);
  }

  @Post('verify-otp')
  public async verifyOtp(@Body() rawBody: unknown) {
    const parsed = VerifyOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Mã OTP không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const result = await this.authService.verifyOtpCode(parsed.data);
    return buildSuccessEnvelope(result);
  }

  @Post('reset-password')
  public async resetPassword(@Req() req: Request, @Body() rawBody: unknown) {
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const parsed = ResetPasswordWithOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      const attempt = this.captchaService.recordFailure('FORGOT_OTP', ip);
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Dữ liệu đặt lại mật khẩu không hợp lệ.',
        undefined,
        { issues: parsed.error.issues, ...attempt },
      );
    }
    const result = await this.authService.resetPasswordWithOtp(parsed.data, ip);
    return buildSuccessEnvelope(result);
  }

  @Post('refresh')
  public async refresh(
    @Req() req: Request,
    @Body() rawBody: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = RefreshSchema.safeParse(rawBody ?? {});
    const cookieHeader = req.headers.cookie ?? '';
    const cookieToken = cookieHeader
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('vnsg_refresh_token='))
      ?.split('=')[1];

    const refreshToken = parsed.success ? parsed.data.refreshToken ?? cookieToken : cookieToken;
    if (!refreshToken) {
      throw new VnsgDomainException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_MISSING',
        'Thiếu Refresh Token.',
      );
    }

    const pair = await this.authService.rotateRefreshToken(decodeURIComponent(refreshToken));
    this.setSessionCookies(res, pair.refreshToken, pair.rememberMe);

    return buildSuccessEnvelope({
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      rememberMe: pair.rememberMe,
      user: pair.user,
    });
  }

  @Post('logout')
  public async logout(
    @Req() req: VnsgAuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(req.vnsgUser?.userId);
    this.clearSessionCookies(res);
    return buildSuccessEnvelope({ loggedOut: true });
  }

  @Get('me')
  @UseGuards(VnsgJwtAuthGuard)
  public async me(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const profile = await this.authService.getProfile(user.tenantId, user.userId);
    return buildSuccessEnvelope(profile);
  }

  @Patch('me/profile')
  @UseGuards(VnsgJwtAuthGuard)
  public async updateMyProfile(
    @Req() req: VnsgAuthenticatedRequest,
    @Body() rawBody: unknown,
  ) {
    const parsed = UpdateMyProfileSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin cá nhân không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const updated = await this.authService.updateMyProfile(user.tenantId, user.userId, parsed.data);
    return buildSuccessEnvelope(updated);
  }

  @Post('me/change-password')
  @UseGuards(VnsgJwtAuthGuard)
  public async changeMyPassword(
    @Req() req: VnsgAuthenticatedRequest,
    @Body() rawBody: unknown,
  ) {
    const parsed = ChangeMyPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Thông tin đổi mật khẩu không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const result = await this.authService.changeMyPassword(user.tenantId, user.userId, parsed.data);
    return buildSuccessEnvelope(result);
  }

  @Post('mfa/setup')
  @UseGuards(VnsgJwtAuthGuard)
  public async setupMfa(@Req() req: VnsgAuthenticatedRequest) {
    const user = req.vnsgUser!;
    const setup = await this.authService.setupMfa(user.tenantId, user.userId);
    return buildSuccessEnvelope(setup);
  }

  @Post('mfa/enable')
  @UseGuards(VnsgJwtAuthGuard)
  public async enableMfa(@Req() req: VnsgAuthenticatedRequest, @Body() rawBody: unknown) {
    const parsed = EnableMfaSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Mã TOTP không hợp lệ.',
      );
    }
    const user = req.vnsgUser!;
    const result = await this.authService.enableMfa(user.tenantId, user.userId, parsed.data.totpCode);
    return buildSuccessEnvelope(result);
  }
}
