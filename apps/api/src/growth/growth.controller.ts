import { Body, Controller, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CreatePublicLeadSchema, PublicAiChatRequestSchema } from '@valuos/shared-types';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import { GrowthService } from './growth.service';

@Controller('public')
export class GrowthController {
  constructor(private readonly growthService: GrowthService) {}

  @Post('leads')
  public async captureLead(@Body() rawBody: unknown) {
    const parsed = CreatePublicLeadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Thông tin đăng ký tư vấn / dùng thử không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const result = await this.growthService.captureAndScoreLead(parsed.data);
    return buildSuccessEnvelope(result);
  }

  @Post('chat')
  public async publicChat(@Body() rawBody: unknown, @Req() req: Request) {
    const parsed = PublicAiChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new VnsgDomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Tin nhắn hội thoại không hợp lệ.',
        undefined,
        { issues: parsed.error.issues },
      );
    }
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const result = await this.growthService.handlePublicAiChat(parsed.data, ip);
    return buildSuccessEnvelope(result);
  }
}
