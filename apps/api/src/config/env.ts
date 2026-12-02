import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  REQUEST_BODY_LIMIT: z.string().default('2mb'),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
  DATABASE_URL: z
    .string()
    .min(10)
    .default('postgresql://postgres:postgres@localhost:5432/valuos_vnsg?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  ALLOWED_ORIGINS: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  AI_WORKER_URL: z.string().url().default('http://localhost:8000'),
  INTERNAL_SERVICE_HMAC_SECRET: z
    .string()
    .min(16)
    .default('local-dev-internal-hmac-secret-32b'),
  VNSG_MASTER_KEK_V1: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .optional(),
  VNSG_MASTER_KEK_HEX: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  VNSG_ACTIVE_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  JWT_PRIVATE_KEY: z.string().optional(),
  JWT_PUBLIC_KEY: z.string().optional(),
  VNSG_JWT_SECRET: z
    .string()
    .min(32)
    .default('local-dev-jwt-secret-valuos-vn-must-be-overridden-in-production'),
  VNSG_JWT_REFRESH_SECRET: z
    .string()
    .min(32)
    .default('local-dev-refresh-secret-valuos-vn-must-be-overridden-in-prod'),
  QR_SIGNING_PRIVATE_KEY: z.string().optional(),
  QR_SIGNING_PUBLIC_KEY: z.string().optional(),
  VNSG_QR_SIGNING_PRIVATE_KEY_PEM: z.string().optional(),
  VNSG_QR_SIGNING_PUBLIC_KEY_PEM: z.string().optional(),
  WEBHOOK_SIGNING_SECRET: z.string().min(16).optional(),
  VNSG_WEBHOOK_HMAC_SECRET: z
    .string()
    .min(16)
    .default('local-dev-hmac-secret-valuos-vn'),
  NEXT_PUBLIC_SITE_URL: z.string().url().default('https://valuos.vn'),
  ALERT_WEBHOOK_URL: z.string().optional(),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM_NAME: z.string().default('ĐỊNH GIÁ Tự Động Toàn Trình'),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  BREVO_FROM_EMAIL: z.string().optional(),
  GMAIL_WEBHOOK_URL: z.string().url().optional(),
  GMAIL_WEBHOOK_SECRET: z.string().optional(),
});

export type VnsgEnv = z.infer<typeof EnvSchema> & {
  resolvedAllowedOrigins: string[];
  resolvedMasterKekHex: string;
  resolvedWebhookSecret: string;
};

let cachedEnv: VnsgEnv | null = null;

export function getVnsgEnv(): VnsgEnv {
  if (!cachedEnv) {
    const raw = EnvSchema.parse(process.env);
    const originsRaw = raw.ALLOWED_ORIGINS ?? raw.CORS_ORIGINS;
    const resolvedAllowedOrigins = originsRaw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    if (raw.NODE_ENV === 'production' && resolvedAllowedOrigins.includes('*')) {
      throw new Error(
        'VNSG_SECURITY_CONFIG_ERROR: Tuyệt đối cấm sử dụng wildcard "*" trong ALLOWED_ORIGINS ở môi trường Production.',
      );
    }

    cachedEnv = {
      ...raw,
      resolvedAllowedOrigins,
      resolvedMasterKekHex: raw.VNSG_MASTER_KEK_V1 ?? raw.VNSG_MASTER_KEK_HEX,
      resolvedWebhookSecret: raw.WEBHOOK_SIGNING_SECRET ?? raw.VNSG_WEBHOOK_HMAC_SECRET,
    };
  }
  return cachedEnv;
}

export function resetVnsgEnvCache(): void {
  cachedEnv = null;
}
