'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  VNSG_TAX_CODE_REGEX,
  VNSG_TENANT_CODE_REGEX,
  type VnsgSelfRegisterRole,
} from '@valuos/shared-types';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ShieldCheck,
  QrCode,
  HelpCircle,
  ArrowRight,
  KeyRound,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Building2,
  UserCheck,
  Sparkles,
  Search,
  RefreshCw,
  BadgeCheck,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { SearchableSelect } from '@/components/ui/searchable-select';
import {
  getRememberedLoginEmail,
  getRememberedTenantCode,
  saveRememberedLoginEmail,
  useVnsgSessionStore,
  type VnsgSessionUser,
} from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

type AuthMode = 'LOGIN' | 'REGISTER' | 'FORGOT';

interface VerifiedTenantInfo {
  verified: boolean;
  tenantCode: string;
  legalName: string;
  taxCode: string;
}

interface VerifiedTaxInfo {
  verified: boolean;
  taxCode: string;
  companyName: string;
  address: string;
  source: 'MASOTHUE_COM' | 'VIETQR_TAX_REGISTRY';
  taxVerificationToken: string;
}

// Đăng ký tổ chức mới CHỈ cho phép 2 vai trò Chủ doanh nghiệp (Ban Giám đốc)
const REGISTER_ROLES: Array<{ value: VnsgSelfRegisterRole; label: string; desc: string }> = [
  {
    value: 'DIRECTOR',
    label: 'Giám đốc Doanh nghiệp TĐG',
    desc: 'Chủ doanh nghiệp: Ký số Tầng 3, Miễn trừ có điều kiện, Tạo nhân sự & Quản trị toàn công ty',
  },
  {
    value: 'DEPUTY_DIRECTOR',
    label: 'Phó Giám đốc Doanh nghiệp TĐG',
    desc: 'Ban Giám đốc: Điều hành hồ sơ 7 giai đoạn, Ký số Chứng thư & Tạo tài khoản nhân sự tổ chức',
  },
];

export default function AuthGatewayHomePage() {
  const router = useRouter();
  const user = useVnsgSessionStore((s) => s.user);
  const hydrated = useVnsgSessionStore((s) => s.hydrated);
  const hydrateSession = useVnsgSessionStore((s) => s.hydrateSession);
  const setSession = useVnsgSessionStore((s) => s.setSession);
  const triggerSplash = useUiTransitionStore((s) => s.triggerSplash);
  const pulseStepTransition = useUiTransitionStore((s) => s.pulseStepTransition);

  const [mode, setMode] = useState<AuthMode>('LOGIN');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null,
  );

  // ============================================================================
  // MODE 1: TWO-STEP STRICT LOGIN (BƯỚC 1: KIỂM TRA MÃ TỔ CHỨC -> BƯỚC 2: GMAIL & PASS)
  // ============================================================================
  const [loginTenantCode, setLoginTenantCode] = useState('');
  const [verifiedTenant, setVerifiedTenant] = useState<VerifiedTenantInfo | null>(null);
  const [tenantChecking, setTenantChecking] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPw, setLoginShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaTotpCode, setMfaTotpCode] = useState('');

  // ============================================================================
  // MODE 2: REGISTER ORGANIZATION WITH GMAIL + MASOTHUE.COM VERIFICATION
  // ============================================================================
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPw, setRegConfirmPw] = useState('');
  const [regShowPw, setRegShowPw] = useState(false);
  const [regShowConfirmPw, setRegShowConfirmPw] = useState(false);
  const [regRole, setRegRole] = useState<VnsgSelfRegisterRole>('DIRECTOR');
  const [regTaxCode, setRegTaxCode] = useState('');
  const [taxChecking, setTaxChecking] = useState(false);
  const [verifiedTax, setVerifiedTax] = useState<VerifiedTaxInfo | null>(null);

  // ============================================================================
  // MODE 3: FORGOT PASSWORD OTP GMAIL
  // ============================================================================
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [forgotShowPw, setForgotShowPw] = useState(false);
  const [forgotShowConfirmPw, setForgotShowConfirmPw] = useState(false);
  const [otpCountdownSec, setOtpCountdownSec] = useState(0);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const autoCheckedRememberedRef = useRef(false);

  const verifyTenantByCode = useCallback(async (rawCode: string, silentError = false) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (!VNSG_TENANT_CODE_REGEX.test(cleaned)) {
      if (!silentError) {
        setBanner({
          type: 'error',
          text: 'Mã tổ chức không đúng cấu trúc quy định (chỉ chấp nhận dạng DG-XXXX-XXXX hoặc VNSG-DEFAULT).',
        });
      }
      return;
    }

    if (!silentError) setBanner(null);
    setTenantChecking(true);
    try {
      const info = await vnsgApiRequest<VerifiedTenantInfo>(
        `/auth/verify-tenant?tenantCode=${encodeURIComponent(cleaned)}`,
        { method: 'GET', authenticated: false },
      );
      setVerifiedTenant(info);
      setLoginTenantCode(info.tenantCode);
      if (!silentError) {
        setBanner({
          type: 'success',
          text: `Đã xác thực tổ chức: ${info.legalName}. Mời nhập Gmail và Mật khẩu để đăng nhập.`,
        });
      }
    } catch (err) {
      setVerifiedTenant(null);
      if (!silentError) {
        setBanner({
          type: 'error',
          text:
            err instanceof VnsgApiError
              ? err.message
              : 'Không thể kiểm tra Mã tổ chức. Vui lòng thử lại sau.',
        });
      }
    } finally {
      setTenantChecking(false);
    }
  }, []);

  useEffect(() => {
    void hydrateSession();
    const rememberedEmail = getRememberedLoginEmail();
    const rememberedTenant = getRememberedTenantCode();
    if (rememberedEmail) {
      setLoginEmail(rememberedEmail);
      setRememberMe(true);
    }
    if (rememberedTenant && !autoCheckedRememberedRef.current) {
      autoCheckedRememberedRef.current = true;
      setLoginTenantCode(rememberedTenant);
      if (VNSG_TENANT_CODE_REGEX.test(rememberedTenant)) {
        void verifyTenantByCode(rememberedTenant, true);
      }
    }
  }, [hydrateSession, verifyTenantByCode]);

  // Nếu người dùng đã có phiên đăng nhập hợp lệ, điều hướng ngay sang /dashboard (Zero-Flash)
  useEffect(() => {
    if (hydrated && user) {
      router.replace('/dashboard');
    }
  }, [hydrated, user, router]);

  useEffect(() => {
    if (otpCountdownSec <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCountdownSec]);

  async function handleCheckTaxCode() {
    setBanner(null);
    const cleaned = regTaxCode.trim();
    if (!VNSG_TAX_CODE_REGEX.test(cleaned)) {
      setVerifiedTax(null);
      setBanner({
        type: 'error',
        text: 'Mã số thuế không hợp lệ. Vui lòng nhập đúng 10 chữ số (hoặc 10 số-3 số chi nhánh, VD: 0312345678).',
      });
      return;
    }

    setTaxChecking(true);
    try {
      const result = await vnsgApiRequest<VerifiedTaxInfo>(
        `/auth/lookup-tax-code?taxCode=${encodeURIComponent(cleaned)}`,
        { method: 'GET', authenticated: false },
      );
      setVerifiedTax(result);
      setBanner({
        type: 'success',
        text: `Đã tra cứu thành công từ ${
          result.source === 'MASOTHUE_COM' ? 'masothue.com' : 'Cổng thông tin Doanh nghiệp Quốc gia'
        }: ${result.companyName}`,
      });
    } catch (err) {
      setVerifiedTax(null);
      setBanner({
        type: 'error',
        text:
          err instanceof VnsgApiError
            ? err.message
            : 'Không tìm thấy Mã số thuế doanh nghiệp trên masothue.com. Vui lòng kiểm tra lại.',
      });
    } finally {
      setTaxChecking(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);

    if (!verifiedTenant) {
      await verifyTenantByCode(loginTenantCode, false);
      return;
    }

    setBusy(true);
    try {
      const res = await vnsgApiRequest<{
        accessToken: string;
        rememberMe: boolean;
        user: VnsgSessionUser;
      }>('/auth/login', {
        method: 'POST',
        authenticated: false,
        body: {
          tenantCode: verifiedTenant.tenantCode,
          email: loginEmail.trim().toLowerCase(),
          password: loginPassword,
          rememberMe,
          ...(mfaRequired && mfaTotpCode ? { mfaTotpCode: mfaTotpCode.trim() } : {}),
        },
      });
      saveRememberedLoginEmail(loginEmail, rememberMe, verifiedTenant.tenantCode);

      // Kích hoạt Splash 2.5s & chuyển route NGAY phía sau overlay — chống chớp 100%
      triggerSplash({
        durationMs: 2500,
        noticeText: `Đăng nhập thành công — Xin chào ${res.user.fullName}!`,
        noticeTone: 'success',
        waitForPath: '/dashboard',
      });
      setSession(res.user, res.accessToken, res.rememberMe);
      router.replace('/dashboard');
    } catch (err) {
      if (err instanceof VnsgApiError) {
        if (err.code === 'MFA_TOTP_REQUIRED') {
          setMfaRequired(true);
          setBanner({ type: 'info', text: err.message });
        } else {
          setBanner({ type: 'error', text: err.message });
        }
      } else {
        setBanner({
          type: 'error',
          text: 'Không thể kết nối máy chủ API ĐỊNH GIÁ. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau giây lát.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const cleanedEmail = regEmail.trim().toLowerCase();
    if (!cleanedEmail.endsWith('@gmail.com') && !cleanedEmail.endsWith('@googlemail.com')) {
      setBanner({
        type: 'error',
        text: 'Đăng ký bắt buộc sử dụng địa chỉ Gmail (@gmail.com).',
      });
      return;
    }
    if (!verifiedTax || verifiedTax.taxCode !== regTaxCode.trim()) {
      setBanner({
        type: 'error',
        text: 'Vui lòng nhập đúng Mã số thuế và bấm nút "Kiểm tra" để tự động tải Tên Doanh nghiệp từ masothue.com trước khi đăng ký.',
      });
      return;
    }
    if (regPassword !== regConfirmPw) {
      setBanner({ type: 'error', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }

    setBusy(true);
    try {
      const res = await vnsgApiRequest<{
        accessToken: string;
        rememberMe: boolean;
        user: VnsgSessionUser;
      }>('/auth/register', {
        method: 'POST',
        authenticated: false,
        body: {
          fullName: regFullName.trim(),
          email: cleanedEmail,
          password: regPassword,
          role: regRole,
          taxCode: verifiedTax.taxCode,
          companyName: verifiedTax.companyName,
          taxVerificationToken: verifiedTax.taxVerificationToken,
        },
      });
      saveRememberedLoginEmail(cleanedEmail, true, res.user.tenantCode);

      // Kích hoạt Splash 2.5s + chuyển route NGAY phía sau overlay — chống chớp 100%
      triggerSplash({
        durationMs: 2500,
        noticeText: `Đăng ký thành công! Mã tổ chức duy nhất của bạn: ${res.user.tenantCode}`,
        noticeTone: 'success',
        waitForPath: '/dashboard',
      });
      setSession(res.user, res.accessToken, true);
      router.replace('/dashboard');
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof VnsgApiError
            ? err.message
            : 'Đăng ký tài khoản Gmail thất bại. Vui lòng kiểm tra thông tin và thử lại.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const cleaned = forgotEmail.trim().toLowerCase();
    if (!cleaned.endsWith('@gmail.com') && !cleaned.endsWith('@googlemail.com')) {
      setBanner({ type: 'error', text: 'Vui lòng nhập đúng địa chỉ Gmail (@gmail.com).' });
      return;
    }

    setBusy(true);
    try {
      const res = await vnsgApiRequest<{
        sent: boolean;
        expiresInSeconds: number;
        message: string;
      }>('/auth/forgot-password', {
        method: 'POST',
        authenticated: false,
        body: { email: cleaned },
      });
      setForgotStep(2);
      setOtpCountdownSec(res.expiresInSeconds);
      setOtpDigits(['', '', '', '', '', '']);
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof VnsgApiError
            ? err.message
            : 'Không thể gửi mã OTP tới Gmail. Vui lòng thử lại.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleResetWithOtp(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const otpCode = otpDigits.join('');
    if (!/^\d{6}$/.test(otpCode)) {
      setBanner({ type: 'error', text: 'Vui lòng nhập đầy đủ 6 chữ số OTP gửi về Gmail.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setBanner({ type: 'error', text: 'Mật khẩu mới nhập lại không khớp.' });
      return;
    }

    setBusy(true);
    try {
      const res = await vnsgApiRequest<{ reset: boolean; message: string }>(
        '/auth/reset-password',
        {
          method: 'POST',
          authenticated: false,
          body: {
            email: forgotEmail.trim().toLowerCase(),
            otpCode,
            newPassword,
          },
        },
      );
      setLoginEmail(forgotEmail.trim().toLowerCase());
      setLoginPassword('');
      setMode('LOGIN');
      setForgotStep(1);
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof VnsgApiError ? err.message : 'Đặt lại mật khẩu thất bại. Vui lòng thử lại.',
      });
    } finally {
      setBusy(false);
    }
  }

  function handleOtpChange(idx: number, raw: string) {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const spread = digitsOnly.slice(0, 6).split('');
      setOtpDigits((prev) => prev.map((_, i) => spread[i] ?? ''));
      otpRefs.current[Math.min(5, spread.length - 1)]?.focus();
      return;
    }
    setOtpDigits((prev) => prev.map((v, i) => (i === idx ? digitsOnly : v)));
    if (digitsOnly && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  }

  const pwChecks = {
    len: regPassword.length >= 8,
    upper: /[A-Z]/.test(regPassword),
    lower: /[a-z]/.test(regPassword),
    num: /\d/.test(regPassword),
  };

  // ZERO-FLASH GUARD: Ngay khi user đã xác thực xong, không bao giờ render lại form đăng nhập
  if (user) {
    return <div className="min-h-screen bg-[#eef2f8]" aria-hidden="true" />;
  }

  return (
    <div className="flex min-h-screen flex-col p-3 sm:p-5 lg:p-8">
      <div className="vnsg-glass-shell mx-auto flex w-full max-w-[1440px] flex-1 flex-col overflow-hidden rounded-[30px]">
        {/* Top Frosted Header (Chỉ giữ BrandLogo vàng đồng nổi bật — FAQ & Tra cứu QR đã đưa vào thẻ chính) */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/75 bg-white/35 px-6 py-4">
          <BrandLogo href="/" size="md" />
        </header>

        {/* Main Split Luxury Auth Grid */}
        <main className="grid flex-1 grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12 lg:p-12">
          {/* Left Column: Prominent Hero Hologram Card */}
          <section className="lg:col-span-6">
            <div className="vnsg-hologram-card rounded-[28px] p-7 sm:p-9">
              <div className="relative z-10 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#d9b25f]/80 bg-white/85 px-3.5 py-1.5 text-[11px] font-bold text-[#7a5010] shadow-sm">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#c7932e]" />
                    <span>Chuẩn Luật Giá 16/2023/QH15 • NĐ 78/2024 • Hệ Thông tư 30–42/2024/TT-BTC</span>
                  </div>

                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                    <div className="vnsg-dragon-halo-glow absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(245,205,98,0.55)_0%,transparent_72%)] blur-sm" />
                    <Image
                      src="/brand/logo-dinh-gia.png"
                      alt="Biểu trưng Rồng Vàng ĐỊNH GIÁ"
                      width={64}
                      height={64}
                      priority
                      className="relative z-10 h-full w-full object-contain drop-shadow-[0_8px_18px_rgba(180,124,24,0.48)]"
                    />
                  </div>
                </div>

                <div>
                  <h1 className="text-3xl font-black leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-[42px]">
                    Hệ điều hành{' '}
                    <span className="vnsg-gold-title inline-block">ĐỊNH GIÁ</span>
                  </h1>
                  <div className="mt-3">
                    <span className="vnsg-slogan-badge inline-flex items-center rounded-2xl px-4 py-1.5 text-sm font-black uppercase tracking-[0.18em] sm:text-base">
                      Tự Động Toàn Trình
                    </span>
                  </div>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-700">
                    Nền tảng thẩm định giá khép kín chuẩn pháp lý Việt Nam: cô lập tuyệt đối dữ liệu
                    từng tổ chức theo Mã tổ chức riêng biệt, tự động khóa Hard Gates 7 giai đoạn,
                    tính giá số học Decimal không dùng Excel, ký số Chứng thư QR Ed25519 và lưu trữ
                    bất biến WORM 10 năm.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/80 pt-5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <ShieldCheck className="h-4 w-4 text-[#2f6fed]" />
                    Xác thực Mã tổ chức &amp; phân quyền chặt chẽ trước khi truy cập dữ liệu
                  </span>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href="/faq"
                      onClick={() => pulseStepTransition()}
                      className="vnsg-glass-pill inline-flex items-center gap-2 rounded-full border border-[#d9b25f]/70 px-4 py-2 text-xs font-bold text-[#7a5010] transition hover:bg-white"
                    >
                      <HelpCircle className="h-4 w-4 text-[#c7932e]" />
                      FAQ &amp; Hỏi đáp
                    </Link>
                    <Link
                      href="/verify"
                      onClick={() => pulseStepTransition()}
                      className="vnsg-cobalt-btn inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold"
                    >
                      <QrCode className="h-4 w-4" />
                      Tra cứu QR Chứng thư
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right Column: Strict Multi-Tenant Auth Frosted Card */}
          <section className="lg:col-span-6">
            <div className="vnsg-glass-card mx-auto w-full max-w-[520px] rounded-[26px] p-6 sm:p-8">
              {/* Mode Switcher Pills */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/90 bg-slate-100/75 p-1.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setBanner(null);
                  }}
                  className={`rounded-xl py-2.5 transition ${
                    mode === 'LOGIN'
                      ? 'bg-white text-[#2f6fed] shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('REGISTER');
                    setBanner(null);
                  }}
                  className={`rounded-xl py-2.5 transition ${
                    mode === 'REGISTER'
                      ? 'bg-white text-[#2f6fed] shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Đăng ký Gmail
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('FORGOT');
                    setForgotStep(1);
                    setBanner(null);
                  }}
                  className={`rounded-xl py-2.5 transition ${
                    mode === 'FORGOT'
                      ? 'bg-white text-[#2f6fed] shadow-sm'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Quên mật khẩu
                </button>
              </div>

              {banner && (
                <div
                  className={`mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                    banner.type === 'error'
                      ? 'border-rose-200 bg-rose-50/95 text-rose-800'
                      : banner.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
                        : 'border-blue-200 bg-blue-50/95 text-blue-800'
                  }`}
                >
                  {banner.type === 'error' ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{banner.text}</span>
                </div>
              )}

              {/* MODE 1: TWO-STEP STRICT RBAC LOGIN BY MÃ TỔ CHỨC */}
              {mode === 'LOGIN' && (
                <form onSubmit={(e) => void handleLoginSubmit(e)} className="mt-6 space-y-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Đăng nhập hệ thống ĐỊNH GIÁ
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Bước 1: Xác thực <strong>Mã tổ chức</strong> hợp lệ ➔ Bước 2: Đăng nhập bằng
                      Gmail &amp; Mật khẩu theo phân quyền của tổ chức.
                    </p>
                  </div>

                  {/* BƯỚC 1: MÃ TỔ CHỨC */}
                  <div>
                    <label className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Mã tổ chức *</span>
                      <span className="font-mono text-[10px] font-semibold text-slate-400">
                        Định dạng: DG-XXXX-XXXX
                      </span>
                    </label>

                    {!verifiedTenant ? (
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            required
                            maxLength={16}
                            value={loginTenantCode}
                            onChange={(e) => {
                              const cleaned = e.target.value
                                .toUpperCase()
                                .replace(/[^A-Z0-9-]/g, '');
                              setLoginTenantCode(cleaned);
                              setVerifiedTenant(null);
                            }}
                            placeholder="VD: DG-AB12-CD34 hoặc VNSG-DEFAULT"
                            className="vnsg-glass-input w-full rounded-2xl py-3 pl-10 pr-3 font-mono text-sm font-bold uppercase tracking-wider text-slate-900"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={tenantChecking || !loginTenantCode.trim()}
                          onClick={() => void verifyTenantByCode(loginTenantCode, false)}
                          className="vnsg-cobalt-btn inline-flex shrink-0 items-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-bold disabled:opacity-50"
                        >
                          <Search className="h-4 w-4" />
                          {tenantChecking ? 'Đang kiểm...' : 'Kiểm tra'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                            <span className="font-mono text-xs font-black text-emerald-800">
                              {verifiedTenant.tenantCode}
                            </span>
                            <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                              MST: {verifiedTenant.taxCode}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs font-extrabold text-slate-900">
                            {verifiedTenant.legalName}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setVerifiedTenant(null);
                            setLoginPassword('');
                            setBanner(null);
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Đổi mã
                        </button>
                      </div>
                    )}
                  </div>

                  {/* BƯỚC 2: CHỈ MỞ KHÓA SAU KHI XÁC THỰC MÃ TỔ CHỨC THÀNH CÔNG */}
                  {verifiedTenant ? (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">
                          Địa chỉ Gmail đăng nhập *
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="email"
                            required
                            autoComplete="username"
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                            placeholder="tenban@gmail.com"
                            className="vnsg-glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-slate-900"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">
                          Mật khẩu *
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type={loginShowPw ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="current-password"
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Nhập mật khẩu bảo mật..."
                            className="vnsg-glass-input w-full rounded-2xl py-3 pl-10 pr-11 text-sm text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => setLoginShowPw((v) => !v)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            aria-label="Hiện hoặc ẩn mật khẩu"
                          >
                            {loginShowPw ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {mfaRequired && (
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-[#1d4ed8]">
                            Mã xác thực MFA TOTP (6 số từ Authenticator)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={mfaTotpCode}
                            onChange={(e) => setMfaTotpCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="000000"
                            className="vnsg-glass-input w-full rounded-2xl px-4 py-3 font-mono text-base font-bold tracking-[0.3em] text-slate-900"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                          <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-[#2f6fed] focus:ring-[#2f6fed]"
                          />
                          <span>Ghi nhớ mật khẩu &amp; đăng nhập (30 ngày)</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('FORGOT');
                            setForgotStep(1);
                            setForgotEmail(loginEmail);
                            setBanner(null);
                          }}
                          className="text-xs font-bold text-[#2f6fed] hover:underline"
                        >
                          Quên mật khẩu?
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold disabled:opacity-60"
                      >
                        <span>
                          {busy ? 'Đang xác thực phân quyền...' : 'Đăng nhập vào Dashboard'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/55 px-4 py-4 text-center text-xs text-slate-600">
                      <Lock className="mx-auto mb-1.5 h-5 w-5 text-slate-400" />
                      Vui lòng nhập chính xác <strong>Mã tổ chức</strong> và bấm{' '}
                      <strong>Kiểm tra</strong> để tải tên Doanh nghiệp trước khi nhập Gmail &amp;
                      Mật khẩu.
                    </div>
                  )}

                  <p className="text-center text-xs text-slate-500">
                    Doanh nghiệp chưa có tổ chức?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('REGISTER');
                        setBanner(null);
                      }}
                      className="font-bold text-[#2f6fed] hover:underline"
                    >
                      Đăng ký Doanh nghiệp bằng Gmail
                    </button>
                  </p>
                </form>
              )}

              {/* MODE 2: REGISTER ORGANIZATION WITH GMAIL + MASOTHUE.COM CHECK */}
              {mode === 'REGISTER' && (
                <form onSubmit={(e) => void handleRegisterSubmit(e)} className="mt-5 space-y-3.5">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Đăng ký Doanh nghiệp bằng Gmail
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Dành cho Ban Giám đốc đăng ký tổ chức mới. Hệ thống xác thực Mã số thuế qua{' '}
                      <strong>masothue.com</strong> và cấp tự động <strong>Mã tổ chức</strong> duy
                      nhất.
                    </p>
                  </div>

                  {/* MÃ SỐ THUẾ + NÚT KIỂM TRA MASOTHUE.COM */}
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Mã số thuế Doanh nghiệp *</span>
                      <span className="text-[10px] font-semibold text-[#8c672b]">
                        Tra cứu chuẩn masothue.com
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        required
                        maxLength={14}
                        value={regTaxCode}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9-]/g, '');
                          setRegTaxCode(cleaned);
                          if (verifiedTax && verifiedTax.taxCode !== cleaned.trim()) {
                            setVerifiedTax(null);
                          }
                        }}
                        placeholder="VD: 0312345678 hoặc 0312345678-001"
                        className="vnsg-glass-input flex-1 rounded-xl px-3.5 py-2.5 font-mono text-xs font-bold text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={taxChecking || !regTaxCode.trim()}
                        onClick={() => void handleCheckTaxCode()}
                        className="vnsg-cobalt-btn inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        <Search className="h-3.5 w-3.5" />
                        {taxChecking ? 'Đang tra...' : 'Kiểm tra'}
                      </button>
                    </div>
                  </div>

                  {/* TÊN DOANH NGHIỆP / NGÂN HÀNG — READ-ONLY TỰ ĐỘNG TẢI TỪ MASOTHUE.COM */}
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Tên Doanh nghiệp / Ngân hàng *</span>
                      {verifiedTax ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Đã xác thực &amp; Khóa chống sửa
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400">
                          Tự động tải sau khi bấm Kiểm tra MST
                        </span>
                      )}
                    </label>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        required
                        readOnly
                        value={verifiedTax?.companyName ?? ''}
                        placeholder="Bấm 'Kiểm tra' mã số thuế để tải tự động tên doanh nghiệp..."
                        className="vnsg-glass-input w-full cursor-not-allowed rounded-xl bg-slate-100/80 py-2.5 pl-8 pr-9 text-xs font-bold text-slate-800"
                      />
                      <Lock className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    </div>
                    {verifiedTax?.address && (
                      <p className="mt-1 truncate text-[10px] text-slate-500">
                        Địa chỉ ĐKKD: {verifiedTax.address}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Họ và tên Chủ doanh nghiệp *
                      </label>
                      <input
                        required
                        value={regFullName}
                        onChange={(e) => setRegFullName(e.target.value)}
                        placeholder="Nguyễn Minh Tuấn"
                        className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Địa chỉ Gmail (@gmail.com) *
                      </label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="giamdoc@gmail.com"
                        className="vnsg-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {/* VAI TRÒ PHÂN QUYỀN: CHỈ CÓ 2 TÙY CHỌN GIÁM ĐỐC & PHÓ GIÁM ĐỐC */}
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Vai trò phân quyền *
                    </label>
                    <SearchableSelect
                      value={regRole}
                      onChange={(val) => setRegRole(val as VnsgSelfRegisterRole)}
                      leadingIcon={<UserCheck className="h-4 w-4 text-[#2f6fed]" />}
                      searchPlaceholder="Tìm nhanh vai trò Ban Giám đốc..."
                      options={REGISTER_ROLES.map((r) => ({
                        value: r.value,
                        label: r.label,
                        description: r.desc,
                      }))}
                      buttonClassName="py-2.5"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Mật khẩu mạnh *
                      </label>
                      <div className="relative">
                        <input
                          type={regShowPw ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="VD: DinhGia@2026"
                          className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setRegShowPw((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          aria-label="Hiện hoặc ẩn mật khẩu đăng ký"
                        >
                          {regShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Nhập lại mật khẩu *
                      </label>
                      <div className="relative">
                        <input
                          type={regShowConfirmPw ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={regConfirmPw}
                          onChange={(e) => setRegConfirmPw(e.target.value)}
                          placeholder="Xác nhận mật khẩu"
                          className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setRegShowConfirmPw((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          aria-label="Hiện hoặc ẩn mật khẩu xác nhận"
                        >
                          {regShowConfirmPw ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                    {[
                      { ok: pwChecks.len, label: '≥ 8 ký tự' },
                      { ok: pwChecks.upper, label: '1 chữ HOA' },
                      { ok: pwChecks.lower, label: '1 chữ thường' },
                      { ok: pwChecks.num, label: '1 chữ số' },
                    ].map((c) => (
                      <span
                        key={c.label}
                        className={`rounded-full px-2.5 py-0.5 ${
                          c.ok
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {c.ok ? '✓' : '•'} {c.label}
                      </span>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !verifiedTax}
                    className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>
                      {busy
                        ? 'Đang khởi tạo Tổ chức & Mã tổ chức...'
                        : 'Đăng ký Doanh nghiệp & Cấp Mã tổ chức'}
                    </span>
                  </button>
                </form>
              )}

              {/* MODE 3: FORGOT PASSWORD WITH GMAIL OTP */}
              {mode === 'FORGOT' && (
                <div className="mt-6">
                  {forgotStep === 1 ? (
                    <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-4">
                      <div>
                        <h2 className="text-lg font-extrabold text-slate-900">
                          Khôi phục mật khẩu bằng OTP Gmail
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Nhập địa chỉ Gmail đã đăng ký — hệ thống sẽ gửi mã OTP 6 chữ số (hiệu lực
                          5 phút) trực tiếp về hộp thư Gmail của bạn.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">
                          Địa chỉ Gmail nhận mã OTP *
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="email"
                            required
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            placeholder="tenban@gmail.com"
                            className="vnsg-glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-slate-900"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>
                          {busy ? 'Đang gửi mã OTP về Gmail...' : 'Gửi mã OTP 6 số về Gmail'}
                        </span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={(e) => void handleResetWithOtp(e)} className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-lg font-extrabold text-slate-900">
                            Nhập mã OTP &amp; Mật khẩu mới
                          </h2>
                          <p className="text-xs text-slate-500">
                            Đã gửi OTP tới <strong className="text-slate-800">{forgotEmail}</strong>
                          </p>
                        </div>
                        <span className="rounded-full bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-[#2f6fed]">
                          {Math.floor(otpCountdownSec / 60)}:
                          {String(otpCountdownSec % 60).padStart(2, '0')}
                        </span>
                      </div>

                      <div>
                        <label className="mb-2 block text-xs font-bold text-slate-700">
                          Mã OTP 6 chữ số từ Gmail *
                        </label>
                        <div className="grid grid-cols-6 gap-2">
                          {otpDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={digit}
                              onChange={(e) => handleOtpChange(idx, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Backspace' && !digit && idx > 0) {
                                  otpRefs.current[idx - 1]?.focus();
                                }
                              }}
                              className="vnsg-glass-input h-12 rounded-xl text-center font-mono text-lg font-extrabold text-[#2f6fed]"
                            />
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            Mật khẩu mới *
                          </label>
                          <div className="relative">
                            <input
                              type={forgotShowPw ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Ít nhất 8 ký tự, Hoa+Thường+Số"
                              className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => setForgotShowPw((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              aria-label="Hiện hoặc ẩn mật khẩu mới"
                            >
                              {forgotShowPw ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            Xác nhận mật khẩu mới *
                          </label>
                          <div className="relative">
                            <input
                              type={forgotShowConfirmPw ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={confirmNewPassword}
                              onChange={(e) => setConfirmNewPassword(e.target.value)}
                              placeholder="Nhập lại mật khẩu mới"
                              className="vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-9 text-xs text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => setForgotShowConfirmPw((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              aria-label="Hiện hoặc ẩn xác nhận mật khẩu mới"
                            >
                              {forgotShowConfirmPw ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {busy ? 'Đang xác thực OTP...' : 'Xác thực OTP & Đặt lại mật khẩu'}
                        </span>
                      </button>

                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => setForgotStep(1)}
                          className="font-semibold text-slate-500 hover:text-slate-900"
                        >
                          ← Đổi địa chỉ Gmail
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => void handleRequestOtp(e as unknown as FormEvent)}
                          className="font-bold text-[#2f6fed] hover:underline"
                        >
                          Gửi lại mã OTP mới
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
