export type VnsgLeadSegment = 'APPRAISAL_FIRM' | 'BANK' | 'ASSET_OWNER' | 'PUBLIC_VERIFIER';
export type VnsgLeadTier = 'HOT' | 'WARM' | 'COLD';

export interface LeadScoringInput {
  leadSegment: VnsgLeadSegment;
  email: string;
  taxCode?: string | null;
  roleTitle?: string | null;
  monthlyCaseVolume?: number | null;
  licensedAppraiserCount?: number | null;
  bankIntegrationNeeded?: boolean;
  requestedDemoOrEnterprise?: boolean;
  trialCasesCreated?: number;
  deepContentViews?: number;
  askedSecurityOrHsm?: boolean;
  inactiveDays?: number;
}

export interface LeadScoringResult {
  score: number;
  firmographicScore: number;
  behavioralScore: number;
  penalties: number;
  tier: VnsgLeadTier;
  slaMinutes: number;
  requiresImmediateHandover: boolean;
  recommendedPackage: 'STARTER' | 'GROWTH' | 'ENTERPRISE_BANK' | 'B2B2C_ROUTING';
  reasons: string[];
}

const DISPOSABLE_DOMAINS = new Set<string>([
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
]);

const DECISION_MAKER_KEYWORDS = [
  'giám đốc',
  'giam doc',
  'phó giám đốc',
  'pho giam doc',
  'trưởng phòng',
  'truong phong',
  'ceo',
  'coo',
  'cto',
  'director',
  'head of',
  'chủ tịch',
  'chu tich',
];

const TAX_CODE_REGEX = /^\d{10}(-\d{3})?$/;

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  return DISPOSABLE_DOMAINS.has(domain);
}

export function isDecisionMakerTitle(roleTitle?: string | null): boolean {
  if (!roleTitle) {
    return false;
  }
  const normalized = roleTitle.trim().toLowerCase();
  return DECISION_MAKER_KEYWORDS.some((kw) => normalized.includes(kw));
}

export function computeLeadScore(input: LeadScoringInput): LeadScoringResult {
  let firmographic = 0;
  let behavioral = 0;
  let penalties = 0;
  const reasons: string[] = [];

  if (input.leadSegment === 'BANK') {
    firmographic += 30;
    reasons.push('Phân khúc Ngân hàng (+30)');
  } else if (input.leadSegment === 'APPRAISAL_FIRM') {
    const validTax = Boolean(input.taxCode && TAX_CODE_REGEX.test(input.taxCode.trim()));
    firmographic += validTax ? 20 : 12;
    reasons.push(
      validTax
        ? 'Doanh nghiệp TĐG có MST hợp lệ (+20)'
        : 'Doanh nghiệp TĐG chưa xác thực MST (+12)',
    );
  } else if (input.leadSegment === 'ASSET_OWNER') {
    firmographic += 10;
    reasons.push('Khách hàng có nhu cầu thẩm định B2B2C (+10)');
  }

  const appraisers = input.licensedAppraiserCount ?? 0;
  if (appraisers >= 5) {
    firmographic += 10;
    reasons.push('Đội ngũ >= 5 Thẩm định viên hành nghề (+10)');
  } else if (appraisers >= 1) {
    firmographic += 5;
    reasons.push('Đội ngũ 1–4 Thẩm định viên hành nghề (+5)');
  }

  const volume = input.monthlyCaseVolume ?? 0;
  if (volume >= 100) {
    firmographic += 15;
    reasons.push('Sản lượng >= 100 hồ sơ/tháng (+15)');
  } else if (volume >= 30) {
    firmographic += 10;
    reasons.push('Sản lượng 30–99 hồ sơ/tháng (+10)');
  } else if (volume > 0) {
    firmographic += 5;
    reasons.push('Sản lượng < 30 hồ sơ/tháng (+5)');
  }

  if (isDecisionMakerTitle(input.roleTitle)) {
    firmographic += 10;
    reasons.push('Người ra quyết định cấp lãnh đạo (+10)');
  }

  if (input.bankIntegrationNeeded) {
    firmographic += 10;
    reasons.push('Có nhu cầu tích hợp Open API Ngân hàng (+10)');
  }

  const cappedFirmographic = Math.min(50, firmographic);

  if (input.requestedDemoOrEnterprise) {
    behavioral += 25;
    reasons.push('Chủ động đặt lịch Demo / hỏi gói Enterprise (+25)');
  }

  if ((input.trialCasesCreated ?? 0) >= 2) {
    behavioral += 25;
    reasons.push('Đạt mốc PQL >= 2 hồ sơ trên bản Trial (+25)');
  }

  if ((input.deepContentViews ?? 0) >= 3) {
    behavioral += 10;
    reasons.push('Đọc >= 3 nội dung pháp lý/kỹ thuật chuyên sâu (+10)');
  }

  if (input.askedSecurityOrHsm) {
    behavioral += 10;
    reasons.push('Quan tâm sâu VNSG-Shield Core / Ký số HSM (+10)');
  }

  const cappedBehavioral = Math.min(50, behavioral);

  if (isDisposableEmail(input.email)) {
    penalties += 30;
    reasons.push('Email dùng một lần (-30)');
  }

  if ((input.inactiveDays ?? 0) >= 14) {
    penalties += 15;
    reasons.push('Không tương tác >= 14 ngày (-15)');
  }

  const score = Math.max(0, Math.min(100, cappedFirmographic + cappedBehavioral - penalties));

  let tier: VnsgLeadTier = 'COLD';
  let slaMinutes = 1440;
  if (score >= 75) {
    tier = 'HOT';
    slaMinutes = 5;
  } else if (score >= 40) {
    tier = 'WARM';
    slaMinutes = 120;
  }

  let recommendedPackage: LeadScoringResult['recommendedPackage'] = 'STARTER';
  if (input.leadSegment === 'ASSET_OWNER') {
    recommendedPackage = 'B2B2C_ROUTING';
  } else if (input.leadSegment === 'BANK' || input.bankIntegrationNeeded || volume >= 250) {
    recommendedPackage = 'ENTERPRISE_BANK';
  } else if (volume >= 80 || appraisers >= 5) {
    recommendedPackage = 'GROWTH';
  }

  return {
    score,
    firmographicScore: cappedFirmographic,
    behavioralScore: cappedBehavioral,
    penalties,
    tier,
    slaMinutes,
    requiresImmediateHandover: tier === 'HOT',
    recommendedPackage,
    reasons,
  };
}
