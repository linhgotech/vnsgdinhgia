/**
 * VALUOS-VN Observability — SLA Breach & VNSG-Shield Critical Security Alert Dispatcher
 * Gửi cảnh báo tức thời qua Telegram/Slack Webhook kèm xác thực HMAC-SHA256.
 */
import crypto from 'node:crypto';

/**
 * @param {{
 *   webhookUrl: string;
 *   hmacSecret: string;
 *   severity: 'WARNING' | 'CRITICAL';
 *   category: 'SLA_BREACH' | 'SHIELD_SECURITY' | 'WORM_DR_FAILURE';
 *   title: string;
 *   details: Record<string, unknown>;
 * }} params
 */
export async function dispatchVnsgAlert(params) {
  const payload = JSON.stringify({
    service: 'VALUOS-VN',
    timestamp: new Date().toISOString(),
    severity: params.severity,
    category: params.category,
    title: params.title,
    details: params.details,
  });

  const signature = crypto
    .createHmac('sha256', params.hmacSecret)
    .update(payload, 'utf8')
    .digest('hex');

  const res = await fetch(params.webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-VNSG-Alert-Signature': `sha256=${signature}`,
    },
    body: payload,
  });

  if (!res.ok) {
    throw new Error(`ALERT_WEBHOOK_FAILED: HTTP ${res.status}`);
  }
}

if (process.argv[1]?.endsWith('sla-security-alert.mjs')) {
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  const hmacSecret = process.env.VNSG_WEBHOOK_HMAC_SECRET || 'local-test-secret';
  if (!webhookUrl) {
    console.log('ALERT_DRY_RUN: ALERT_WEBHOOK_URL chưa cấu hình — chế độ kiểm tra cục bộ hợp lệ.');
    process.exit(0);
  }
  await dispatchVnsgAlert({
    webhookUrl,
    hmacSecret,
    severity: 'WARNING',
    category: 'SLA_BREACH',
    title: 'VALUOS-VN Alert Heartbeat Check',
    details: { status: 'ready' },
  });
}
