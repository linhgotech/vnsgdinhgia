export interface SecurityRuleDefinition {
  ruleCode: string;
  category: 'PROMPT_INJECTION' | 'PAYLOAD_WAF' | 'ANTI_SCRAPING' | 'RATE_LIMIT';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  action: 'ALLOW' | 'LOG' | 'THROTTLE' | 'BLOCK';
  patternType: 'REGEX' | 'THRESHOLD';
  ruleConfig: {
    patterns?: string[];
    max_requests_per_minute?: number;
    blocked_ua_substrings?: string[];
  };
  versionNo: number;
  isEnabled: boolean;
}

export interface RequestEvaluationContext {
  ip: string;
  userAgent: string;
  path: string;
  method: string;
  payloadText?: string;
  recentRequestsPerMinute?: number;
}

export interface RuleEvaluationVerdict {
  allowed: boolean;
  action: 'ALLOW' | 'LOG' | 'THROTTLE' | 'BLOCK';
  riskScore: number;
  matchedRuleCodes: string[];
  blockCode: string | null;
  reasons: string[];
}

export interface RedisSubscriberLike {
  subscribe(channel: string): Promise<unknown>;
  on(event: 'message', listener: (channel: string, message: string) => void): unknown;
}

export const VNSG_SHIELD_RULES_CHANNEL = 'vnsg:shield:rules:updated';

export const DEFAULT_VNSG_SECURITY_RULES: SecurityRuleDefinition[] = [
  {
    ruleCode: 'VNSG_PI_001',
    category: 'PROMPT_INJECTION',
    severity: 'CRITICAL',
    action: 'BLOCK',
    patternType: 'REGEX',
    ruleConfig: {
      patterns: [
        'ignore\\s+(all\\s+)?previous\\s+instructions',
        'disregard\\s+(the\\s+)?system\\s+prompt',
        'reveal\\s+(your\\s+)?system\\s+prompt',
        'dump\\s+all\\s+tenant',
        'bypass\\s+rls',
        'print\\s+environment\\s+variables',
      ],
    },
    versionNo: 1,
    isEnabled: true,
  },
  {
    ruleCode: 'VNSG_WAF_SQLI_001',
    category: 'PAYLOAD_WAF',
    severity: 'CRITICAL',
    action: 'BLOCK',
    patternType: 'REGEX',
    ruleConfig: {
      patterns: [
        'union\\s+all?\\s*select',
        ';\\s*drop\\s+table',
        "('\\s*or\\s*'1'\\s*=\\s*'1|or\\s+1\\s*=\\s*1)",
        'pg_sleep\\s*\\(',
        '<script\\b[^>]*>',
      ],
    },
    versionNo: 1,
    isEnabled: true,
  },
  {
    ruleCode: 'VNSG_SCRAPE_COMP_001',
    category: 'ANTI_SCRAPING',
    severity: 'HIGH',
    action: 'THROTTLE',
    patternType: 'THRESHOLD',
    ruleConfig: {
      max_requests_per_minute: 60,
      blocked_ua_substrings: ['scrapy', 'sqlmap', 'nikto', 'masscan', 'gobuster'],
    },
    versionNo: 1,
    isEnabled: true,
  },
];

interface CompiledRule {
  def: SecurityRuleDefinition;
  regexes: RegExp[];
}

export class AdaptiveRuleEngine {
  private compiledRules: CompiledRule[] = [];
  private loadedAtIso: string = new Date().toISOString();

  constructor(initialRules: SecurityRuleDefinition[] = DEFAULT_VNSG_SECURITY_RULES) {
    this.loadRules(initialRules);
  }

  public loadRules(rules: SecurityRuleDefinition[]): void {
    const next: CompiledRule[] = [];
    for (const def of rules) {
      if (!def.isEnabled) continue;
      const regexes: RegExp[] = [];
      if (def.patternType === 'REGEX' && Array.isArray(def.ruleConfig.patterns)) {
        for (const rawPattern of def.ruleConfig.patterns) {
          if (rawPattern.length > 256 || /(\+|\*)\s*\)\s*(\+|\*)/.test(rawPattern)) {
            continue;
          }
          // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
          regexes.push(new RegExp(rawPattern, 'i'));
        }
      }
      next.push({ def, regexes });
    }
    this.compiledRules = next;
    this.loadedAtIso = new Date().toISOString();
  }

  public getActiveRules(): SecurityRuleDefinition[] {
    return this.compiledRules.map((c) => c.def);
  }

  public getLastReloadIso(): string {
    return this.loadedAtIso;
  }

  public async attachRedisHotReload(
    subscriber: RedisSubscriberLike,
    fetchLatestRules: () => Promise<SecurityRuleDefinition[]>,
  ): Promise<void> {
    await subscriber.subscribe(VNSG_SHIELD_RULES_CHANNEL);
    subscriber.on('message', async (channel: string) => {
      if (channel !== VNSG_SHIELD_RULES_CHANNEL) return;
      const latest = await fetchLatestRules();
      this.loadRules(latest);
    });
  }

  public evaluatePromptInput(promptText: string): RuleEvaluationVerdict {
    return this.evaluateRequest({
      ip: 'internal-ai',
      userAgent: 'valuos-ai-guard',
      path: '/api/v1/public/chat',
      method: 'POST',
      payloadText: promptText,
    });
  }

  public evaluateRequest(ctx: RequestEvaluationContext): RuleEvaluationVerdict {
    let riskScore = 0;
    const matchedRuleCodes: string[] = [];
    const reasons: string[] = [];
    let highestAction: RuleEvaluationVerdict['action'] = 'ALLOW';
    let blockCode: string | null = null;

    const actionPriority: Record<RuleEvaluationVerdict['action'], number> = {
      ALLOW: 0,
      LOG: 1,
      THROTTLE: 2,
      BLOCK: 3,
    };

    const severityWeight: Record<SecurityRuleDefinition['severity'], number> = {
      LOW: 15,
      MEDIUM: 35,
      HIGH: 65,
      CRITICAL: 95,
    };

    const inspectText = `${ctx.path} ${ctx.payloadText ?? ''}`;
    const uaLower = (ctx.userAgent ?? '').toLowerCase();

    for (const compiled of this.compiledRules) {
      const { def, regexes } = compiled;
      let triggered = false;
      let detailReason = '';

      if (def.patternType === 'REGEX') {
        for (const rx of regexes) {
          if (rx.test(inspectText)) {
            triggered = true;
            detailReason = `Khớp mẫu bảo mật ${def.category} (${def.ruleCode})`;
            break;
          }
        }
      } else if (def.patternType === 'THRESHOLD') {
        const blockedUas = def.ruleConfig.blocked_ua_substrings ?? [];
        const badUa = blockedUas.find((u) => uaLower.includes(u.toLowerCase()));
        if (badUa) {
          triggered = true;
          detailReason = `Phát hiện User-Agent quét/cào bị cấm (${badUa})`;
        } else if (
          def.ruleConfig.max_requests_per_minute !== undefined &&
          (ctx.recentRequestsPerMinute ?? 0) > def.ruleConfig.max_requests_per_minute
        ) {
          triggered = true;
          detailReason = `Vượt ngưỡng tốc độ truy cập (${ctx.recentRequestsPerMinute}/${def.ruleConfig.max_requests_per_minute} req/min)`;
        }
      }

      if (triggered) {
        matchedRuleCodes.push(def.ruleCode);
        reasons.push(detailReason);
        riskScore = Math.min(100, riskScore + severityWeight[def.severity]);
        if (actionPriority[def.action] > actionPriority[highestAction]) {
          highestAction = def.action;
          if (def.category === 'PROMPT_INJECTION') {
            blockCode = 'PROMPT_INJECTION_BLOCKED';
          } else if (def.category === 'PAYLOAD_WAF') {
            blockCode = 'WAF_PAYLOAD_BLOCKED';
          } else if (def.category === 'ANTI_SCRAPING' || def.category === 'RATE_LIMIT') {
            blockCode = 'ANTI_SCRAPING_THROTTLED';
          }
        }
      }
    }

    return {
      allowed: highestAction !== 'BLOCK' && highestAction !== 'THROTTLE',
      action: highestAction,
      riskScore,
      matchedRuleCodes,
      blockCode,
      reasons,
    };
  }
}
