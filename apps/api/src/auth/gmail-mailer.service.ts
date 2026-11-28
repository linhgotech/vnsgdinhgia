import tls from 'node:tls';
import { Injectable } from '@nestjs/common';
import { getVnsgEnv } from '../config/env';

export interface OtpMailDeliveryResult {
  delivered: boolean;
  channel: 'GMAIL_SMTP' | 'RESEND_HTTPS' | 'DEV_PREVIEW';
  maskedRecipient: string;
  devOtpCode?: string;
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
      ? 'Bạn vừa yêu cầu đặt lại mật khẩu trên hệ thống ĐỊNH GIÁ — Toàn Trình.'
      : 'Chào mừng bạn đăng ký tài khoản hệ thống ĐỊNH GIÁ — Toàn Trình.';

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:0;padding:32px;background:#EEF2F7;font-family:'Segoe UI',Arial,sans-serif;color:#0F172A;">
  <div style="max-width:540px;margin:0 auto;background:#FFFFFF;border-radius:20px;border:1px solid #E2E8F0;overflow:hidden;box-shadow:0 16px 40px rgba(15,23,42,0.08);">
    <div style="padding:24px 28px;background:linear-gradient(135deg,#1E3A8A,#2F6FED);color:#FFFFFF;">
      <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;">ĐỊNH GIÁ</div>
      <div style="font-size:12px;color:#FDE68A;letter-spacing:0.14em;text-transform:uppercase;margin-top:2px;">Toàn Trình • Chuẩn Pháp lý Luật Giá 16/2023</div>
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

async function sendViaGmailSmtps(params: {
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
    const socket = tls.connect(
      {
        host: params.host,
        port: params.port,
        servername: params.host,
        rejectUnauthorized: true,
      },
      () => undefined,
    );

    socket.setTimeout(12_000);
    let buffer = '';
    let step = 0;

    const cleanFail = (err: Error) => {
      socket.destroy();
      reject(err);
    };

    const writeCmd = (cmd: string) => {
      socket.write(`${cmd}\r\n`, 'utf8');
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

    const processLine = (line: string) => {
      const code = Number(line.slice(0, 3));
      const isFinalLine = line.length < 4 || line[3] === ' ';
      if (!isFinalLine) return;

      if (step === 0 && code === 220) {
        step = 1;
        writeCmd('EHLO dinhgia.valuos.vn');
      } else if (step === 1 && code === 250) {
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
        socket.end();
        resolve();
      } else {
        cleanFail(new Error(`SMTP_ERROR_${code}: ${line}`));
      }
    };

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim().length > 0) {
          processLine(line);
        }
      }
    });

    socket.on('timeout', () => cleanFail(new Error('SMTP_TIMEOUT')));
    socket.on('error', (err) => cleanFail(err));
  });
}

@Injectable()
export class GmailMailerService {
  public async sendOtpEmail(input: {
    toEmail: string;
    otpCode: string;
    purpose: 'RESET_PASSWORD' | 'REGISTER';
    expiresMinutes: number;
  }): Promise<OtpMailDeliveryResult> {
    const env = getVnsgEnv();
    const subject =
      input.purpose === 'RESET_PASSWORD'
        ? `[ĐỊNH GIÁ Toàn Trình] Mã OTP khôi phục mật khẩu: ${input.otpCode}`
        : `[ĐỊNH GIÁ Toàn Trình] Mã OTP xác thực Gmail: ${input.otpCode}`;
    const html = buildOtpEmailHtml({
      recipientEmail: input.toEmail,
      otpCode: input.otpCode,
      purpose: input.purpose,
      expiresMinutes: input.expiresMinutes,
    });
    const maskedRecipient = maskEmailAddress(input.toEmail);

    if (env.SMTP_USER && env.SMTP_PASS) {
      await sendViaGmailSmtps({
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
    }

    if (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${env.SMTP_FROM_NAME} <${env.RESEND_FROM_EMAIL}>`,
          to: [input.toEmail],
          subject,
          html,
        }),
      });
      if (!res.ok) {
        throw new Error(`RESEND_API_FAILED_${res.status}`);
      }
      return {
        delivered: true,
        channel: 'RESEND_HTTPS',
        maskedRecipient,
      };
    }

    if (env.NODE_ENV !== 'production') {
      return {
        delivered: false,
        channel: 'DEV_PREVIEW',
        maskedRecipient,
        devOtpCode: input.otpCode,
      };
    }

    throw new Error('GMAIL_SMTP_NOT_CONFIGURED');
  }
}
