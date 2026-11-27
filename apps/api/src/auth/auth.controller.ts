import { Body, Controller, HttpStatus, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import { AuthService } from './auth.service';

const LoginSchema = z.object({
  tenantCode: z.string().min(2).max(64),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  mfaTotpCode: z.string().regex(/^\d{6}$/).optional(),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  public async login(
    @Body() rawBody: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = LoginSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu đăng nhập không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }

    const pair = await this.authService.login(parsed.data);
    res.cookie('vnsg_refresh_token', pair.refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    return buildSuccessEnvelope({
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      user: pair.user,
    });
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
    res.cookie('vnsg_refresh_token', pair.refreshToken, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    return buildSuccessEnvelope({
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      user: pair.user,
    });
  }
}
