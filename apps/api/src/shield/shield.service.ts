import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import {
  AdaptiveRuleEngine,
  AuditChainRecord,
  AuditHashChainService,
  DEFAULT_VNSG_SECURITY_RULES,
  EnvelopeCryptoService,
  QrSignatureService,
  SecurityRuleDefinition,
  VNSG_GENESIS_PREV_HASH,
  VNSG_SHIELD_RULES_CHANNEL,
} from '@valuos/vnsg-shield';
import { getVnsgEnv } from '../config/env';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class VnsgShieldService implements OnModuleInit, OnModuleDestroy {
  public readonly crypto: EnvelopeCryptoService;
  public readonly auditChain: AuditHashChainService;
  public readonly ruleEngine: AdaptiveRuleEngine;
  public readonly qrSigner: QrSignatureService;

  private redisSub: Redis | null = null;
  private redisPub: Redis | null = null;

  constructor(private readonly prisma: PrismaService) {
    const env = getVnsgEnv();
    const qrPriv = env.QR_SIGNING_PRIVATE_KEY ?? env.VNSG_QR_SIGNING_PRIVATE_KEY_PEM;
    const qrPub = env.QR_SIGNING_PUBLIC_KEY ?? env.VNSG_QR_SIGNING_PUBLIC_KEY_PEM;
    this.crypto = new EnvelopeCryptoService({
      masterKekHex: env.resolvedMasterKekHex,
      activeKeyVersion: env.VNSG_ACTIVE_KEY_VERSION,
    });
    this.auditChain = new AuditHashChainService();
    this.ruleEngine = new AdaptiveRuleEngine(DEFAULT_VNSG_SECURITY_RULES);
    this.qrSigner = new QrSignatureService(
      qrPriv && qrPub
        ? {
            privateKeyPem: qrPriv,
            publicKeyPem: qrPub,
          }
        : undefined,
    );
  }

  public async onModuleInit(): Promise<void> {
    const env = getVnsgEnv();
    if (env.NODE_ENV === 'test') {
      return;
    }
    try {
      await this.reloadRulesFromDatabase();
      const redisUrl = env.REDIS_URL.trim();
      const skipLocalRedisInProd =
        !redisUrl ||
        (env.NODE_ENV === 'production' &&
          (redisUrl.includes('localhost') || redisUrl.includes('127.0.0.1')));
      if (skipLocalRedisInProd) {
        return;
      }
      const redisOpts = {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 500, 2000)),
      };
      this.redisSub = new Redis(redisUrl, redisOpts);
      this.redisPub = new Redis(redisUrl, redisOpts);
      this.redisSub.on('error', () => undefined);
      this.redisPub.on('error', () => undefined);
      await this.redisSub.connect();
      await this.redisPub.connect();
      await this.ruleEngine.attachRedisHotReload(this.redisSub, () => this.fetchRulesFromDatabase());
    } catch {
      // Fallback an toàn giữ luật DB / DEFAULT_VNSG_SECURITY_RULES khi chạy không có Redis (vd: Render Free Web Service)
      if (this.redisSub) {
        this.redisSub.disconnect();
        this.redisSub = null;
      }
      if (this.redisPub) {
        this.redisPub.disconnect();
        this.redisPub = null;
      }
    }
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.redisSub) {
      await this.redisSub.quit().catch(() => undefined);
    }
    if (this.redisPub) {
      await this.redisPub.quit().catch(() => undefined);
    }
  }

  public async fetchRulesFromDatabase(): Promise<SecurityRuleDefinition[]> {
    const rows = await this.prisma.vnsgSecurityRule.findMany({
      where: { isEnabled: true },
      orderBy: { ruleCode: 'asc' },
    });
    if (rows.length === 0) {
      return DEFAULT_VNSG_SECURITY_RULES;
    }
    return rows.map((row) => ({
      ruleCode: row.ruleCode,
      category: row.category as SecurityRuleDefinition['category'],
      severity: row.severity as SecurityRuleDefinition['severity'],
      action: row.action as SecurityRuleDefinition['action'],
      patternType: row.patternType as SecurityRuleDefinition['patternType'],
      ruleConfig: row.ruleConfig as SecurityRuleDefinition['ruleConfig'],
      versionNo: row.versionNo,
      isEnabled: row.isEnabled,
    }));
  }

  public async reloadRulesFromDatabase(): Promise<{ loadedCount: number; loadedAtIso: string }> {
    const rules = await this.fetchRulesFromDatabase();
    this.ruleEngine.loadRules(rules);
    if (this.redisPub) {
      await this.redisPub
        .publish(VNSG_SHIELD_RULES_CHANNEL, JSON.stringify({ reloadedAt: new Date().toISOString() }))
        .catch(() => undefined);
    }
    return {
      loadedCount: this.ruleEngine.getActiveRules().length,
      loadedAtIso: this.ruleEngine.getLastReloadIso(),
    };
  }

  public async appendAuditRecord(input: {
    tenantId: string;
    entityType: string;
    entityId: string;
    action: string;
    actorUserId?: string | null;
    payload: Record<string, unknown>;
  }): Promise<AuditChainRecord> {
    const latest = await this.prisma.vnsgAuditHashChain.findFirst({
      where: { tenantId: input.tenantId },
      orderBy: { sequenceNo: 'desc' },
    });

    const nextSeq = latest ? Number(latest.sequenceNo) + 1 : 1;
    const prevHash = latest ? latest.recordHash : VNSG_GENESIS_PREV_HASH;
    const createdAt = new Date();
    const createdAtIso = createdAt.toISOString();

    const signed = this.auditChain.createSignedRecord({
      tenantId: input.tenantId,
      sequenceNo: nextSeq,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      actorUserId: input.actorUserId ?? null,
      payload: input.payload,
      createdAtIso,
      prevHash,
    });

    await this.prisma.vnsgAuditHashChain.create({
      data: {
        tenantId: input.tenantId,
        sequenceNo: BigInt(signed.sequenceNo),
        entityType: signed.entityType,
        entityId: signed.entityId,
        action: signed.action,
        actorUserId: signed.actorUserId ?? null,
        payloadJson: signed.payload as object,
        prevHash: signed.prevHash,
        recordHash: signed.recordHash,
        createdAt,
      },
    });

    return signed;
  }

  public async recordSecurityEvent(input: {
    tenantId?: string | null;
    eventType: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    ruleCode?: string | null;
    riskScore: number;
    sourceIp?: string | null;
    userAgent?: string | null;
    actorUserId?: string | null;
    details: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.vnsgSecurityEvent.create({
      data: {
        tenantId: input.tenantId ?? null,
        eventType: input.eventType,
        severity: input.severity,
        ruleCode: input.ruleCode ?? null,
        riskScore: input.riskScore,
        sourceIp: input.sourceIp ?? null,
        userAgent: input.userAgent ?? null,
        actorUserId: input.actorUserId ?? null,
        detailsJson: input.details as object,
      },
    });
  }
}
