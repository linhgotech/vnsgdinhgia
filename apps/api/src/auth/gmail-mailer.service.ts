import net from 'node:net';
import tls from 'node:tls';
import { Injectable, Logger } from '@nestjs/common';
import { getVnsgEnv } from '../config/env';

export interface OtpMailDeliveryResult {
  delivered: boolean;
  channel:
    | 'RESEND_HTTPS'
    | 'BREVO_HTTPS'
    | 'GMAIL_APPS_SCRIPT_HTTPS'
    | 'GMAIL_SMTP'
    | 'DEV_PREVIEW';
  maskedRecipient: string;
  devOtpCode?: string;
}

export interface NormalizedSenderAddress {
  displayName: string;
  email: string;
  formatted: string;
  asciiFormatted: string;
}

export interface MailChannelDiagnostics {
  resendConfigured: boolean;
  resendSenderEmail: string | null;
  resendUsingSandboxDefault: boolean;
  brevoConfigured: boolean;
  brevoSenderEmail: string | null;
  gmailWebhookConfigured: boolean;
  smtpConfigured: boolean;
  smtpHost: string;
  smtpPort: number;
  activePriorityOrder: string[];
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(3, local.length));
  return `${visible}***@${domain}`;
}

function encodeUtf8Header(text: string): string {
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

function stripDiacriticsToAscii(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .replace(/[^A-Za-z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa địa chỉ người gửi từ biến môi trường (tránh lỗi bọc kép `Name <Name <email>>`
 * hoặc dấu ngoặc kép/khoảng trắng thừa khi dán trên Render Dashboard).
 */
export function normalizeSenderAddress(
  rawFrom: string | undefined,
  fallbackDisplayName: string,
  fallbackEmail?: string,
): NormalizedSenderAddress | null {
  const cleaned = (rawFrom ?? '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();

  // Lấy chính xác địa chỉ email trong cùng (kể cả khi bị bọc nhiều cặp <...>)
  const angleMatches = Array.from(cleaned.matchAll(/<([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)>/g));
  let email = angleMatches.length > 0 ? angleMatches[angleMatches.length - 1][1].trim() : '';

  if (!email) {
    const bareMatch = cleaned.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
    email = bareMatch ? bareMatch[1].trim() : '';
  }

  if (!email && fallbackEmail) {
    email = fallbackEmail.trim();
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }

  let displayName = fallbackDisplayName;
  const firstAngleIdx = cleaned.indexOf('<');
  if (firstAngleIdx > 0) {
    const candidate = cleaned
      .slice(0, firstAngleIdx)
      .replace(/[<>",;]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (candidate.length >= 2) {
      displayName = candidate;
    }
  }

  const safeDisplayName = displayName.replace(/[<>",;]/g, ' ').replace(/\s+/g, ' ').trim();
  const asciiName = stripDiacriticsToAscii(safeDisplayName) || 'DINH GIA';

  return {
    displayName: safeDisplayName || 'ĐỊNH GIÁ',
    email,
    formatted: safeDisplayName ? `${safeDisplayName} <${email}>` : email,
    asciiFormatted: `${asciiName} <${email}>`,
  };
}

function buildOtpEmailHtml(input: {
  recipientEmail: string;
  otpCode: string;
  purpose: 'RESET_PASSWORD' | 'REGISTER';
  expiresMinutes: number;
}): string {
  const title =
    input.purpose === 'RESET_PASSWORD'
      ? 'Mã OTP Khôi phục Mật khẩu'
      : 'Mã OTP Xác thực Đăng ký Gmail';
  const subtitle =
    input.purpose === 'RESET_PASSWORD'
      ? 'Bạn vừa yêu cầu đặt lại mật khẩu trên hệ thống ĐỊNH GIÁ — Tự Động Toàn Trình.'
      : 'Chào mừng bạn đăng ký tài khoản hệ thống ĐỊNH GIÁ — Tự Động Toàn Trình.';

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:32px;background:#EEF2F7;font-family:'Segoe UI',Arial,sans-serif;color:#0F172A;">
  <div style="max-width:540px;margin:0 auto;background:#FFFFFF;border-radius:20px;border:1px solid #E2E8F0;overflow:hidden;box-shadow:0 16px 40px rgba(15,23,42,0.08);">
    <div style="padding:24px 28px;background:linear-gradient(135deg,#1E3A8A,#2F6FED);color:#FFFFFF;">
      <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;">ĐỊNH GIÁ</div>
      <div style="font-size:12px;color:#FDE68A;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">Tự Động Toàn Trình • Chuẩn Pháp lý Luật Giá 16/2023</div>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 8px;font-size:18px;color:#0F172A;">${title}</h2>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">${subtitle}</p>
      <div style="text-align:center;padding:18px;border-radius:14px;background:#F8FAFC;border:1px dashed #93C5FD;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:#64748B;margin-bottom:6px;">Mã xác thực OTP 6 số</div>
        <div style="font-family:Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0.32em;color:#1D4ED8;">${input.otpCode}</div>
      </div>
      <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#475569;">
        Mã OTP có hiệu lực trong <strong>${input.expiresMinutes} phút</strong> và chỉ dùng 01 lần duy nhất cho tài khoản <strong>${input.recipientEmail}</strong>.
        Tuyệt đối không chia sẻ mã này cho bất kỳ ai.
      </p>
      <hr style="border:none;border-top:1px solid #E2E8F0;margin:22px 0;" />
      <p style="margin:0;font-size:11px;color:#94A3B8;">
        Bảo vệ bởi VNSG-Shield Core (AES-256-GCM • SHA-256 Audit Chain • Zero-Trust RBAC).
      </p>
    </div>
  </div>
</body>
</html>`;
}

function buildOtpEmailText(input: {
  recipientEmail: string;
  otpCode: string;
  purpose: 'RESET_PASSWORD' | 'REGISTER';
  expiresMinutes: number;
}): string {
  const title =
    input.purpose === 'RESET_PASSWORD'
      ? 'Mã OTP Khôi phục Mật khẩu'
      : 'Mã OTP Xác thực Đăng ký Gmail';
  return [
    `ĐỊNH GIÁ — Tự Động Toàn Trình`,
    `${title}`,
    `Mã OTP 6 số của bạn: ${input.otpCode}`,
    `Hiệu lực: ${input.expiresMinutes} phút (áp dụng cho ${input.recipientEmail}).`,
    `Tuyệt đối không chia sẻ mã này cho bất kỳ ai.`,
  ].join('\n');
}

/**
 * Hỗ trợ đầy đủ cả Implicit TLS (cổng 465) VÀ STARTTLS (cổng 587) cho Gmail SMTP.
 */
async function sendViaGmailSmtp(params: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const useStartTls = params.port === 587 || params.port === 25;
    let activeSocket: net.Socket | tls.TLSSocket = useStartTls
      ? net.connect({ host: params.host, port: params.port })
      : tls.connect({
          host: params.host,
          port: params.port,
          servername: params.host,
          rejectUnauthorized: true,
        });

    activeSocket.setTimeout(12_000);
    let buffer = '';
    let step = 0;

    const cleanFail = (err: Error) => {
      activeSocket.destroy();
      reject(err);
    };

    const writeCmd = (cmd: string) => {
      activeSocket.write(`${cmd}\r\n`, 'utf8');
    };

    const htmlBase64 = Buffer.from(params.html, 'utf8')
      .toString('base64')
      .replace(/.{1,76}/g, '$&\r\n');

    const mimeMessage = [
      `From: ${encodeUtf8Header(params.fromName)} <${params.user}>`,
      `To: <${params.to}>`,
      `Subject: ${encodeUtf8Header(params.subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      htmlBase64,
      '.',
    ].join('\r\n');

    const attachSocketListeners = (sock: net.Socket | tls.TLSSocket) => {
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line.trim().length > 0) {
            processLine(line);
          }
        }
      });
      sock.on('timeout', () => cleanFail(new Error('SMTP_TIMEOUT')));
      sock.on('error', (err) => cleanFail(err));
    };

    const processLine = (line: string) => {
      const code = Number(line.slice(0, 3));
      const isFinalLine = line.length < 4 || line[3] === ' ';
      if (!isFinalLine) return;

      if (step === 0 && code === 220) {
        step = 1;
        writeCmd('EHLO dinhgia.lamthutuc.vn');
      } else if (step === 1 && code === 250) {
        if (useStartTls) {
          step = 10;
          writeCmd('STARTTLS');
        } else {
          step = 2;
          writeCmd('AUTH LOGIN');
        }
      } else if (step === 10 && code === 220) {
        const plainSock = activeSocket;
        plainSock.removeAllListeners('data');
        plainSock.removeAllListeners('timeout');
        plainSock.removeAllListeners('error');
        const tlsSock = tls.connect(
          {
            socket: plainSock,
            servername: params.host,
            rejectUnauthorized: true,
          },
          () => {
            step = 11;
            writeCmd('EHLO dinhgia.lamthutuc.vn');
          },
        );
        tlsSock.setTimeout(12_000);
        activeSocket = tlsSock;
        attachSocketListeners(tlsSock);
      } else if (step === 11 && code === 250) {
        step = 2;
        writeCmd('AUTH LOGIN');
      } else if (step === 2 && code === 334) {
        step = 3;
        writeCmd(Buffer.from(params.user, 'utf8').toString('base64'));
      } else if (step === 3 && code === 334) {
        step = 4;
        writeCmd(Buffer.from(params.pass, 'utf8').toString('base64'));
      } else if (step === 4 && code === 235) {
        step = 5;
        writeCmd(`MAIL FROM:<${params.user}>`);
      } else if (step === 5 && code === 250) {
        step = 6;
        writeCmd(`RCPT TO:<${params.to}>`);
      } else if (step === 6 && (code === 250 || code === 251)) {
        step = 7;
        writeCmd('DATA');
      } else if (step === 7 && code === 354) {
        step = 8;
        writeCmd(mimeMessage);
      } else if (step === 8 && code === 250) {
        step = 9;
        writeCmd('QUIT');
        activeSocket.end();
        resolve();
      } else {
        cleanFail(new Error(`SMTP_ERROR_${code}: ${line}`));
      }
    };

    attachSocketListeners(activeSocket);
  });
}

@Injectable()
export class GmailMailerService {
  private readonly logger = new Logger(GmailMailerService.name);

  public getDiagnostics(): MailChannelDiagnostics {
    const env = getVnsgEnv();
    const rawResendFrom = env.RESEND_FROM_EMAIL ?? env.RESEND_FROM;
    const resendSender = env.RESEND_API_KEY
      ? normalizeSenderAddress(rawResendFrom, env.SMTP_FROM_NAME, 'onboarding@resend.dev')
      : null;
    const brevoSender =
      env.BREVO_API_KEY && env.BREVO_FROM_EMAIL
        ? normalizeSenderAddress(env.BREVO_FROM_EMAIL, env.SMTP_FROM_NAME)
        : null;

    const order: string[] = [];
    if (env.RESEND_API_KEY && resendSender) order.push('RESEND_HTTPS');
    if (env.BREVO_API_KEY && brevoSender) order.push('BREVO_HTTPS');
    if (env.GMAIL_WEBHOOK_URL) order.push('GMAIL_APPS_SCRIPT_HTTPS');
    if (env.SMTP_USER && env.SMTP_PASS) order.push('GMAIL_SMTP');

    return {
      resendConfigured: Boolean(env.RESEND_API_KEY && resendSender),
      resendSenderEmail: resendSender?.email ?? null,
      resendUsingSandboxDefault: Boolean(
        env.RESEND_API_KEY && !rawResendFrom && resendSender?.email === 'onboarding@resend.dev',
      ),
      brevoConfigured: Boolean(env.BREVO_API_KEY && brevoSender),
      brevoSenderEmail: brevoSender?.email ?? null,
      gmailWebhookConfigured: Boolean(env.GMAIL_WEBHOOK_URL),
      smtpConfigured: Boolean(env.SMTP_USER && env.SMTP_PASS),
      smtpHost: env.SMTP_HOST,
      smtpPort: env.SMTP_PORT,
      activePriorityOrder: order,
    };
  }

  private async trySendViaResend(params: {
    apiKey: string;
    sender: NormalizedSenderAddress;
    toEmail: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ ok: true } | { ok: false; status: number; body: string }> {
    // Ưu tiên định dạng ASCII chuẩn `DINH GIA Tu Dong Toan Trinh <email>` -> tránh lỗi parser UTF-8/angle-bracket
    // Nếu 422 về định dạng `from`, tự động thử lại bằng email thuần `email@domain`
    const candidateFroms = Array.from(new Set([params.sender.asciiFormatted, params.sender.email]));

    let lastStatus = 500;
    let lastBody = '';
    for (const fromHeader of candidateFroms) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'DINHGIA-VNSG-API/1.0',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [params.toEmail],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
        signal: AbortSignal.timeout(12_000),
      });

      if (res.ok) {
        return { ok: true };
      }

      lastStatus = res.status;
      lastBody = await res.text().catch(() => '');
      const isFromFormatError =
        res.status === 422 && /invalid.*from|from.*field|email address/i.test(lastBody);
      if (!isFromFormatError) {
        break;
      }
    }

    return { ok: false, status: lastStatus, body: lastBody };
  }

  public async sendOtpEmail(input: {
    toEmail: string;
    otpCode: string;
    purpose: 'RESET_PASSWORD' | 'REGISTER';
    expiresMinutes: number;
  }): Promise<OtpMailDeliveryResult> {
    const env = getVnsgEnv();
    const subject =
      input.purpose === 'RESET_PASSWORD'
        ? `[ĐỊNH GIÁ Tự Động Toàn Trình] Mã OTP khôi phục mật khẩu: ${input.otpCode}`
        : `[ĐỊNH GIÁ Tự Động Toàn Trình] Mã OTP xác thực Gmail: ${input.otpCode}`;
    const html = buildOtpEmailHtml({
      recipientEmail: input.toEmail,
      otpCode: input.otpCode,
      purpose: input.purpose,
      expiresMinutes: input.expiresMinutes,
    });
    const text = buildOtpEmailText({
      recipientEmail: input.toEmail,
      otpCode: input.otpCode,
      purpose: input.purpose,
      expiresMinutes: input.expiresMinutes,
    });
    const maskedRecipient = maskEmailAddress(input.toEmail);
    const errors: string[] = [];

    // KÊNH 1 (ƯU TIÊN CAO NHẤT TRÊN RENDER FREE/STARTER): RESEND HTTPS API (Cổng 443)
    if (env.RESEND_API_KEY) {
      const rawFrom = env.RESEND_FROM_EMAIL ?? env.RESEND_FROM;
      const resendSender = normalizeSenderAddress(
        rawFrom,
        env.SMTP_FROM_NAME,
        'onboarding@resend.dev',
      );
      if (!resendSender) {
        const msg = 'RESEND_FROM_INVALID: RESEND_FROM_EMAIL không chứa địa chỉ email hợp lệ.';
        this.logger.error(msg);
        errors.push(msg);
      } else {
        try {
          const result = await this.trySendViaResend({
            apiKey: env.RESEND_API_KEY.trim(),
            sender: resendSender,
            toEmail: input.toEmail,
            subject,
            html,
            text,
          });
          if (result.ok) {
            return { delivered: true, channel: 'RESEND_HTTPS', maskedRecipient };
          }
          const msg = `RESEND_API_FAILED_${result.status}: ${result.body.slice(0, 260)}`;
          this.logger.error(msg);
          errors.push(msg);
        } catch (err) {
          const msg = `RESEND_NETWORK_ERROR: ${err instanceof Error ? err.message : String(err)}`;
          this.logger.error(msg);
          errors.push(msg);
        }
      }
    }

    // KÊNH 2 (MIỄN PHÍ 300 MAIL/NGÀY — HỖ TRỢ GỬI TỪ ĐỊA CHỈ GMAIL ĐÃ XÁC THỰC): BREVO HTTPS API (Cổng 443)
    if (env.BREVO_API_KEY && env.BREVO_FROM_EMAIL) {
      const brevoSender = normalizeSenderAddress(env.BREVO_FROM_EMAIL, env.SMTP_FROM_NAME);
      if (brevoSender) {
        try {
          const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
              'api-key': env.BREVO_API_KEY.trim(),
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              sender: { name: brevoSender.displayName, email: brevoSender.email },
              to: [{ email: input.toEmail }],
              subject,
              htmlContent: html,
              textContent: text,
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.ok) {
            return { delivered: true, channel: 'BREVO_HTTPS', maskedRecipient };
          }
          const errBody = await res.text().catch(() => '');
          const msg = `BREVO_API_FAILED_${res.status}: ${errBody.slice(0, 260)}`;
          this.logger.error(msg);
          errors.push(msg);
        } catch (err) {
          const msg = `BREVO_NETWORK_ERROR: ${err instanceof Error ? err.message : String(err)}`;
          this.logger.error(msg);
          errors.push(msg);
        }
      }
    }

    // KÊNH 3 (MIỄN PHÍ 100% TỪ GMAIL CÁ NHÂN QUA HTTPS 443): GOOGLE APPS SCRIPT RELAY
    if (env.GMAIL_WEBHOOK_URL) {
      try {
        const res = await fetch(env.GMAIL_WEBHOOK_URL, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: env.GMAIL_WEBHOOK_SECRET ?? '',
            to: input.toEmail,
            subject,
            html,
            fromName: env.SMTP_FROM_NAME,
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (res.ok) {
          return { delivered: true, channel: 'GMAIL_APPS_SCRIPT_HTTPS', maskedRecipient };
        }
        const msg = `GMAIL_WEBHOOK_FAILED_${res.status}`;
        this.logger.error(msg);
        errors.push(msg);
      } catch (err) {
        const msg = `GMAIL_WEBHOOK_ERROR: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.error(msg);
        errors.push(msg);
      }
    }

    // KÊNH 4: GMAIL SMTP TRỰC TIẾP (Hỗ trợ cả cổng 465 SMTPS & cổng 587 STARTTLS)
    if (env.SMTP_USER && env.SMTP_PASS) {
      try {
        await sendViaGmailSmtp({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          user: env.SMTP_USER.trim(),
          pass: env.SMTP_PASS.replace(/\s+/g, ''),
          fromName: env.SMTP_FROM_NAME,
          to: input.toEmail,
          subject,
          html,
        });
        return {
          delivered: true,
          channel: 'GMAIL_SMTP',
          maskedRecipient,
        };
      } catch (err) {
        const msg = `GMAIL_SMTP_ERROR: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.error(msg);
        errors.push(msg);
      }
    }

    if (env.NODE_ENV !== 'production' && errors.length === 0) {
      return {
        delivered: false,
        channel: 'DEV_PREVIEW',
        maskedRecipient,
        devOtpCode: input.otpCode,
      };
    }

    if (errors.length === 0) {
      throw new Error('GMAIL_SMTP_NOT_CONFIGURED');
    }
    throw new Error(errors.join(' | '));
  }
}
