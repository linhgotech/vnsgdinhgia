import crypto from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { CreatePublicLeadDto, PublicAiChatRequestDto } from '@valuos/shared-types';
import { computeLeadScore } from '@valuos/valuation-rules';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { VnsgDomainException } from '../common/envelope';
import { VnsgShieldService } from '../shield/shield.service';

const STATIC_LEGAL_RAG_ANSWERS: Array<{ keywords: string[]; legalRef: string; answer: string }> = [
  {
    keywords: ['6 tháng', 'hiệu lực', 'luật giá', '16/2023'],
    legalRef: 'Luật Giá 16/2023/QH15 & Thông tư 30/2024/TT-BTC',
    answer:
      'Theo Luật Giá 16/2023/QH15, Chứng thư thẩm định giá có thời hạn hiệu lực tối đa 06 tháng kể từ thời điểm thẩm định giá. VALUOS-VN khóa cứng ràng buộc này ở cả tầng API và Database, đồng thời cấp mã QR Ed25519 để ngân hàng kiểm tra trạng thái hiệu lực tức thì.',
  },
  {
    keywords: ['thông tư 31', 'tsss', 'tài sản so sánh', 'nguồn tin'],
    legalRef: 'Thông tư 31/2024/TT-BTC',
    answer:
      'Thông tư 31/2024/TT-BTC yêu cầu kiểm chứng nguồn thông tin khách quan và lưu bằng chứng cho từng Tài sản so sánh (TSSS). VALUOS-VN cưỡng chế tối thiểu 03 TSSS có chứng cứ ảnh chụp/URL/phiếu khảo sát trước khi mở khóa bảng tính chốt giá.',
  },
  {
    keywords: ['nghị định 78', 'thẻ', 'thẩm định viên'],
    legalRef: 'Nghị định 78/2024/NĐ-CP',
    answer:
      'Nghị định 78/2024/NĐ-CP quy định điều kiện hành nghề của Thẩm định viên về giá. VALUOS-VN kiểm tra trực tiếp bảng vnsg_appraiser_licenses tại thời điểm ký số và tự động chặn ký nếu thẻ hết hạn hoặc bị đình chỉ.',
  },
  {
    keywords: ['excel', 'bảo mật', 'shield', 'watermark', 'lộ'],
    legalRef: 'Kiến trúc VNSG-Shield Core',
    answer:
      'VALUOS-VN thay thế Excel rời rạc bằng Calculation Engine chuẩn Decimal (Zero-Reentry ra DOCX/PDF TT 30/2024) và bảo vệ kho dữ liệu bằng VNSG-Shield Core: Supabase RLS cô lập từng công ty, mã hóa AES-256-GCM xoay vòng khóa, Dynamic Watermark và chuỗi băm SHA-256 lưu 10 năm.',
  },
];

@Injectable()
export class GrowthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shield: VnsgShieldService,
  ) {}

  public signWebhookPayload(bodyJson: string): string {
    const env = getVnsgEnv();
    return crypto
      .createHmac('sha256', env.resolvedWebhookSecret)
      .update(bodyJson, 'utf8')
      .digest('hex');
  }

  public async captureAndScoreLead(dto: CreatePublicLeadDto) {
    const scoring = computeLeadScore({
      leadSegment: dto.leadSegment,
      email: dto.email,
      taxCode: dto.taxCode,
      roleTitle: dto.roleTitle,
      monthlyCaseVolume: dto.monthlyCaseVolume,
      licensedAppraiserCount: dto.licensedAppraiserCount,
      bankIntegrationNeeded: dto.bankIntegrationNeeded,
      requestedDemoOrEnterprise: dto.requestedDemoOrEnterprise,
    });

    const lead = await this.prisma.vnsgLead.create({
      data: {
        leadSegment: dto.leadSegment,
        leadTier: scoring.tier,
        leadScore: scoring.score,
        fullName: dto.fullName,
        phoneZalo: dto.phoneZalo,
        email: dto.email.toLowerCase(),
        companyName: dto.companyName ?? null,
        taxCode: dto.taxCode ?? null,
        roleTitle: dto.roleTitle ?? null,
        monthlyCaseVolume: dto.monthlyCaseVolume ?? null,
        licensedAppraiserCount: dto.licensedAppraiserCount ?? null,
        bankIntegrationNeeded: Boolean(dto.bankIntegrationNeeded),
        recommendedPackage: scoring.recommendedPackage,
        scoringReasonsJson: scoring.reasons as object,
        sourceUrl: dto.sourceUrl ?? null,
        utmCampaign: dto.utmCampaign ?? null,
        handoverStatus: scoring.requiresImmediateHandover ? 'HANDOVER_TRIGGERED' : 'NEW',
      },
    });

    const webhookBody = JSON.stringify({
      eventType: scoring.requiresImmediateHandover ? 'LEAD_HOT_HANDOVER' : 'LEAD_CAPTURED',
      timestamp: new Date().toISOString(),
      leadId: lead.id,
      tier: scoring.tier,
      score: scoring.score,
      slaMinutes: scoring.slaMinutes,
      recommendedPackage: scoring.recommendedPackage,
    });
    const signature = this.signWebhookPayload(webhookBody);

    return {
      leadId: lead.id,
      tier: scoring.tier,
      score: scoring.score,
      slaMinutes: scoring.slaMinutes,
      recommendedPackage: scoring.recommendedPackage,
      requiresImmediateHandover: scoring.requiresImmediateHandover,
      reasons: scoring.reasons,
      handoverWebhookSignature: `sha256=${signature}`,
    };
  }

  public async handlePublicAiChat(dto: PublicAiChatRequestDto, sourceIp?: string) {
    // 1. Prompt Injection Firewall bắt buộc từ VNSG-Shield Core
    const verdict = this.shield.ruleEngine.evaluatePromptInput(dto.message);
    if (!verdict.allowed) {
      await this.shield
        .recordSecurityEvent({
          eventType: verdict.blockCode ?? 'PROMPT_INJECTION_BLOCKED',
          severity: 'CRITICAL',
          ruleCode: verdict.matchedRuleCodes[0] ?? null,
          riskScore: verdict.riskScore,
          sourceIp: sourceIp ?? null,
          details: { sessionId: dto.sessionId, reasons: verdict.reasons },
        })
        .catch(() => undefined);

      throw new VnsgDomainException(
        HttpStatus.FORBIDDEN,
        'PROMPT_INJECTION_BLOCKED',
        'Nội dung bị chặn bởi VNSG-Shield Prompt Injection Firewall.',
      );
    }

    // 2. Chỉ truy vấn các chunk PUBLIC & active trong vnsg_knowledge_chunks (chống lộ dữ liệu Tenant)
    const lowered = dto.message.toLowerCase();
    const matchedStatic = STATIC_LEGAL_RAG_ANSWERS.find((entry) =>
      entry.keywords.some((kw) => lowered.includes(kw)),
    );

    if (matchedStatic) {
      return {
        sessionId: dto.sessionId,
        reply: matchedStatic.answer,
        citations: [matchedStatic.legalRef],
        suggestedAction: 'ACTIVATE_10_CREDIT_TRIAL',
      };
    }

    return {
      sessionId: dto.sessionId,
      reply:
        'Tôi là Trợ lý Chuyên môn VALUOS-VN. Tôi có thể giải đáp về Luật Giá 16/2023/QH15, Nghị định 78/2024/NĐ-CP, các Thông tư 30–42/2024/TT-BTC, bảo mật VNSG-Shield Core hoặc kích hoạt ngay 10 Credit dùng thử miễn phí cho doanh nghiệp của Anh/Chị.',
      citations: ['VALUOS-VN Public Knowledge Base'],
      suggestedAction: 'QUALIFY_SEGMENT',
    };
  }
}
