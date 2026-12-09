'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { VNSG_TAX_CODE_REGEX, type VnsgSelfRegisterRole } from '@valuos/shared-types';
import {
  Lock,
  Unlock,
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
  BadgeCheck,
  Clock,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { AuthCaptchaBox } from '@/components/ui/auth-captcha-box';
import { SearchableSelect } from '@/components/ui/searchable-select';
import {
  getRememberedLoginEmail,
  saveRememberedLoginEmail,
  useVnsgSessionStore,
  type VnsgSessionUser,
} from '@/hooks/use-rbac';
import { useUiTransitionStore } from '@/hooks/use-ui-transition';
import { VnsgApiError, vnsgApiRequest } from '@/lib/api-client';

type AuthMode = 'LOGIN' | 'REGISTER' | 'FORGOT';

interface VerifiedTaxInfo {
  verified: boolean;
  taxCode: string;
  companyName: string;
  address: string;
  sectorMatched: boolean;
  sectorEvidence?: string;
  source: 'MASOTHUE_COM' | 'VIETQR_TAX_REGISTRY';
  taxVerificationToken: string;
}

interface CaptchaChallengeResponse {
  captchaToken: string;
  svgDataUri: string;
  expiresInSeconds: number;
}

interface SecurityGuardState {
  failCount: number;
  lockSeconds: number;
  captchaRequired: boolean;
  captchaToken: string;
  captchaSvg: string | null;
  captchaAnswer: string;
  captchaLoading: boolean;
}

const INITIAL_GUARD: SecurityGuardState = {
  failCount: 0,
  lockSeconds: 0,
  captchaRequired: false,
  captchaToken: '',
  captchaSvg: null,
  captchaAnswer: '',
  captchaLoading: false,
};

const VALUATION_TAX_ERROR_TEXT =
  'Mã số thuế hiện tại không chính xác hoặc Tổ chức này không hoạt động trong lĩnh vực Thẩm định giá, vui lòng kiểm tra lại.';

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

function RequiredMark() {
  return (
    <span className="ml-0.5 font-extrabold text-[#991b1b]" aria-hidden="true">
      *
    </span>
  );
}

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
  // SECURITY GUARD (SAI QUÁ 3 LẦN -> KHÓA 5S + YÊU CẦU MÃ CAPTCHA) CHO CẢ 3 FORM
  // ============================================================================
  const [loginGuard, setLoginGuard] = useState<SecurityGuardState>(INITIAL_GUARD);
  const [registerGuard, setRegisterGuard] = useState<SecurityGuardState>(INITIAL_GUARD);
  const [forgotGuard, setForgotGuard] = useState<SecurityGuardState>(INITIAL_GUARD);

  // ============================================================================
  // MODE 1: AUTO-ROUTED TENANT LOGIN (CHỈ CẦN GMAIL & MẬT KHẨU)
  // ============================================================================
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPw, setLoginShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaTotpCode, setMfaTotpCode] = useState('');

  // ============================================================================
  // MODE 2: REGISTER VALUATION ORG WITH MST VERIFICATION + 15S COOLDOWN + PROGRESS BAR
  // ============================================================================
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPw, setRegConfirmPw] = useState('');
  const [regShowPw, setRegShowPw] = useState(false);
  const [regShowConfirmPw, setRegShowConfirmPw] = useState(false);
  const [regRole, setRegRole] = useState<VnsgSelfRegisterRole>('DIRECTOR');
  const [regTaxCode, setRegTaxCode] = useState('');
  const [taxLocked, setTaxLocked] = useState(false);
  const [taxChecking, setTaxChecking] = useState(false);
  const [taxProgress, setTaxProgress] = useState(0);
  const [taxCooldownSec, setTaxCooldownSec] = useState(0);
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

  const fetchCaptchaFor = useCallback(
    async (setter: React.Dispatch<React.SetStateAction<SecurityGuardState>>) => {
      setter((prev) => ({ ...prev, captchaLoading: true, captchaAnswer: '' }));
      try {
        const res = await vnsgApiRequest<CaptchaChallengeResponse>('/auth/captcha', {
          method: 'GET',
          authenticated: false,
          suppressGlobalProgress: true,
        });
        setter((prev) => ({
          ...prev,
          captchaToken: res.captchaToken,
          captchaSvg: res.svgDataUri,
          captchaLoading: false,
        }));
      } catch {
        setter((prev) => ({ ...prev, captchaLoading: false }));
      }
    },
    [],
  );

  const applyGuardFailure = useCallback(
    (
      setter: React.Dispatch<React.SetStateAction<SecurityGuardState>>,
      details?: Record<string, unknown>,
    ) => {
      let needCaptcha = false;
      setter((prev) => {
        const serverFailCount =
          typeof details?.failedAttempts === 'number' ? details.failedAttempts : prev.failCount + 1;
        const serverCaptchaReq =
          typeof details?.captchaRequired === 'boolean'
            ? details.captchaRequired
            : serverFailCount >= 3 || prev.captchaRequired;
        const serverLockSec =
          typeof details?.lockSeconds === 'number'
            ? details.lockSeconds
            : serverFailCount >= 3
              ? 5
              : 0;

        needCaptcha = serverCaptchaReq;
        return {
          ...prev,
          failCount: serverFailCount,
          lockSeconds: Math.max(prev.lockSeconds, serverLockSec),
          captchaRequired: serverCaptchaReq,
          captchaAnswer: '',
        };
      });

      if (needCaptcha) {
        void fetchCaptchaFor(setter);
      }
    },
    [fetchCaptchaFor],
  );

  useEffect(() => {
    void hydrateSession();
    const rememberedEmail = getRememberedLoginEmail();
    if (rememberedEmail) {
      setLoginEmail(rememberedEmail);
      setRememberMe(true);
    }
  }, [hydrateSession]);

  // ZERO-FLASH REDIRECT: đã đăng nhập ➔ chuyển ngay vào /dashboard
  useEffect(() => {
    if (hydrated && user) {
      router.replace('/dashboard');
    }
  }, [hydrated, user, router]);

  // Countdown timers: OTP, 15s MST cooldown, và 5s khóa sau 3 lần sai
  useEffect(() => {
    if (otpCountdownSec <= 0) return;
    const t = window.setInterval(() => {
      setOtpCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCountdownSec]);

  useEffect(() => {
    if (taxCooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setTaxCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [taxCooldownSec]);

  useEffect(() => {
    if (loginGuard.lockSeconds <= 0) return;
    const t = window.setInterval(() => {
      setLoginGuard((prev) => ({
        ...prev,
        lockSeconds: prev.lockSeconds > 0 ? prev.lockSeconds - 1 : 0,
      }));
    }, 1000);
    return () => window.clearInterval(t);
  }, [loginGuard.lockSeconds]);

  useEffect(() => {
    if (registerGuard.lockSeconds <= 0) return;
    const t = window.setInterval(() => {
      setRegisterGuard((prev) => ({
        ...prev,
        lockSeconds: prev.lockSeconds > 0 ? prev.lockSeconds - 1 : 0,
      }));
    }, 1000);
    return () => window.clearInterval(t);
  }, [registerGuard.lockSeconds]);

  useEffect(() => {
    if (forgotGuard.lockSeconds <= 0) return;
    const t = window.setInterval(() => {
      setForgotGuard((prev) => ({
        ...prev,
        lockSeconds: prev.lockSeconds > 0 ? prev.lockSeconds - 1 : 0,
      }));
    }, 1000);
    return () => window.clearInterval(t);
  }, [forgotGuard.lockSeconds]);

  // ============================================================================
  // KIỂM TRA MÃ SỐ THUẾ TĐG (CÓ PROGRESS BAR TRÊN FORM + KHÓA 15S + KHÓA Ô MST)
  // ============================================================================
  async function handleCheckTaxCode() {
    if (taxCooldownSec > 0 || taxChecking) return;
    setBanner(null);
    const cleaned = regTaxCode.trim();

    // Khóa đếm ngược 15 giây cho mỗi lần kiểm tra
    setTaxCooldownSec(15);

    if (!VNSG_TAX_CODE_REGEX.test(cleaned)) {
      setVerifiedTax(null);
      setTaxLocked(false);
      setBanner({ type: 'error', text: VALUATION_TAX_ERROR_TEXT });
      return;
    }

    setTaxChecking(true);
    setTaxProgress(16);

    const progressInterval = window.setInterval(() => {
      setTaxProgress((prev) => {
        if (prev >= 90) return prev;
        return Math.min(90, prev + Math.max(4, Math.round((92 - prev) * 0.25)));
      });
    }, 180);

    try {
      const result = await vnsgApiRequest<VerifiedTaxInfo>(
        `/auth/lookup-tax-code?taxCode=${encodeURIComponent(cleaned)}`,
        { method: 'GET', authenticated: false, suppressGlobalProgress: true },
      );
      window.clearInterval(progressInterval);
      setTaxProgress(100);
      setVerifiedTax(result);
      setTaxLocked(true);
      setBanner({
        type: 'success',
        text: `Xác thực thành công doanh nghiệp lĩnh vực Thẩm định giá: ${result.companyName}`,
      });
    } catch (err) {
      window.clearInterval(progressInterval);
      setTaxProgress(100);
      setVerifiedTax(null);
      setTaxLocked(false);
      if (err instanceof VnsgApiError) {
        const retryAfter =
          typeof err.details?.retryAfterSeconds === 'number'
            ? err.details.retryAfterSeconds
            : null;
        if (retryAfter) {
          setTaxCooldownSec(retryAfter);
        }
        setBanner({
          type: 'error',
          text:
            err.code === 'TAX_LOOKUP_COOLDOWN' ? err.message : VALUATION_TAX_ERROR_TEXT,
        });
      } else {
        setBanner({ type: 'error', text: VALUATION_TAX_ERROR_TEXT });
      }
    } finally {
      window.setTimeout(() => {
        setTaxChecking(false);
        setTaxProgress(0);
      }, 320);
    }
  }

  function handleUnlockTaxCodeCheckbox(checked: boolean) {
    if (checked) {
      // Mở khóa đổi MST => lập tức xóa tên công ty & token xác thực cũ để chống sửa MST trước khi bấm Đăng ký
      setTaxLocked(false);
      setVerifiedTax(null);
      setBanner({
        type: 'info',
        text: 'Đã mở khóa ô Mã số thuế TĐG. Vui lòng nhập Mã số thuế mới và bấm Kiểm tra lại.',
      });
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (loginGuard.lockSeconds > 0) return;
    setBanner(null);

    if (loginGuard.captchaRequired && !loginGuard.captchaAnswer.trim()) {
      setBanner({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Mã CAPTCHA hiển thị để xác thực hệ thống.',
      });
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
          email: loginEmail.trim().toLowerCase(),
          password: loginPassword,
          rememberMe,
          ...(mfaRequired && mfaTotpCode ? { mfaTotpCode: mfaTotpCode.trim() } : {}),
          ...(loginGuard.captchaRequired
            ? {
                captchaToken: loginGuard.captchaToken,
                captchaAnswer: loginGuard.captchaAnswer.trim(),
              }
            : {}),
        },
      });
      setLoginGuard(INITIAL_GUARD);
      saveRememberedLoginEmail(loginEmail, rememberMe, res.user.tenantCode);

      // Splash 2,5s hiển thị nổi bật TÊN TỔ CHỨC của user bên dưới slogan Tự Động Toàn Trình (Zero-Flash)
      triggerSplash({
        durationMs: 2500,
        noticeText: `Đăng nhập thành công — Xin chào ${res.user.fullName}!`,
        noticeTone: 'success',
        organizationName: res.user.tenantName,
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
          applyGuardFailure(setLoginGuard, err.details);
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
    if (registerGuard.lockSeconds > 0) return;
    setBanner(null);

    const cleanedEmail = regEmail.trim().toLowerCase();
    if (!cleanedEmail.endsWith('@gmail.com') && !cleanedEmail.endsWith('@googlemail.com')) {
      applyGuardFailure(setRegisterGuard);
      setBanner({
        type: 'error',
        text: 'Đăng ký bắt buộc sử dụng địa chỉ Gmail (@gmail.com).',
      });
      return;
    }
    if (!verifiedTax || !taxLocked || verifiedTax.taxCode !== regTaxCode.trim()) {
      applyGuardFailure(setRegisterGuard);
      setBanner({
        type: 'error',
        text: 'Vui lòng kiểm tra hợp lệ Mã số thuế TĐG thuộc lĩnh vực Thẩm định giá trước khi đăng ký.',
      });
      return;
    }
    if (regPassword !== regConfirmPw) {
      applyGuardFailure(setRegisterGuard);
      setBanner({ type: 'error', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    if (registerGuard.captchaRequired && !registerGuard.captchaAnswer.trim()) {
      setBanner({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Mã CAPTCHA hiển thị để xác thực hệ thống.',
      });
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
          ...(registerGuard.captchaRequired
            ? {
                captchaToken: registerGuard.captchaToken,
                captchaAnswer: registerGuard.captchaAnswer.trim(),
              }
            : {}),
        },
      });
      setRegisterGuard(INITIAL_GUARD);
      saveRememberedLoginEmail(cleanedEmail, true, res.user.tenantCode);

      triggerSplash({
        durationMs: 2500,
        noticeText: `Đăng ký doanh nghiệp thành công! Mã tổ chức: ${res.user.tenantCode}`,
        noticeTone: 'success',
        organizationName: res.user.tenantName,
        waitForPath: '/dashboard',
      });
      setSession(res.user, res.accessToken, true);
      router.replace('/dashboard');
    } catch (err) {
      if (err instanceof VnsgApiError) {
        applyGuardFailure(setRegisterGuard, err.details);
        setBanner({ type: 'error', text: err.message });
      } else {
        setBanner({
          type: 'error',
          text: 'Đăng ký tài khoản Gmail thất bại. Vui lòng kiểm tra thông tin và thử lại.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(e: FormEvent) {
    e.preventDefault();
    if (forgotGuard.lockSeconds > 0) return;
    setBanner(null);

    const cleaned = forgotEmail.trim().toLowerCase();
    if (!cleaned.endsWith('@gmail.com') && !cleaned.endsWith('@googlemail.com')) {
      applyGuardFailure(setForgotGuard);
      setBanner({ type: 'error', text: 'Vui lòng nhập đúng địa chỉ Gmail (@gmail.com).' });
      return;
    }
    if (forgotGuard.captchaRequired && !forgotGuard.captchaAnswer.trim()) {
      setBanner({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Mã CAPTCHA hiển thị để xác thực hệ thống.',
      });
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
        body: {
          email: cleaned,
          ...(forgotGuard.captchaRequired
            ? {
                captchaToken: forgotGuard.captchaToken,
                captchaAnswer: forgotGuard.captchaAnswer.trim(),
              }
            : {}),
        },
      });
      setForgotStep(2);
      setOtpCountdownSec(res.expiresInSeconds);
      setOtpDigits(['', '', '', '', '', '']);
      if (forgotGuard.captchaRequired) {
        void fetchCaptchaFor(setForgotGuard);
      }
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      if (err instanceof VnsgApiError) {
        applyGuardFailure(setForgotGuard, err.details);
        setBanner({ type: 'error', text: err.message });
      } else {
        setBanner({
          type: 'error',
          text: 'Không thể gửi mã OTP tới Gmail. Vui lòng thử lại.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResetWithOtp(e: FormEvent) {
    e.preventDefault();
    if (forgotGuard.lockSeconds > 0) return;
    setBanner(null);

    const otpCode = otpDigits.join('');
    if (!/^\d{6}$/.test(otpCode)) {
      applyGuardFailure(setForgotGuard);
      setBanner({ type: 'error', text: 'Vui lòng nhập đầy đủ 6 chữ số OTP gửi về Gmail.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      applyGuardFailure(setForgotGuard);
      setBanner({ type: 'error', text: 'Mật khẩu mới nhập lại không khớp.' });
      return;
    }
    if (forgotGuard.captchaRequired && !forgotGuard.captchaAnswer.trim()) {
      setBanner({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Mã CAPTCHA hiển thị để xác thực hệ thống.',
      });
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
            ...(forgotGuard.captchaRequired
              ? {
                  captchaToken: forgotGuard.captchaToken,
                  captchaAnswer: forgotGuard.captchaAnswer.trim(),
                }
              : {}),
          },
        },
      );
      setForgotGuard(INITIAL_GUARD);
      setLoginEmail(forgotEmail.trim().toLowerCase());
      setLoginPassword('');
      setMode('LOGIN');
      setForgotStep(1);
      setBanner({ type: 'success', text: res.message });
    } catch (err) {
      if (err instanceof VnsgApiError) {
        applyGuardFailure(setForgotGuard, err.details);
        setBanner({ type: 'error', text: err.message });
      } else {
        setBanner({
          type: 'error',
          text: 'Đặt lại mật khẩu thất bại. Vui lòng thử lại.',
        });
      }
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
        {/* Top Frosted Header (Logo Rồng Vàng & Thương hiệu ĐỊNH GIÁ) */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/75 bg-white/35 px-6 py-4">
          <BrandLogo href="/" size="md" />
        </header>

        {/* Main Split Luxury Auth Grid with Luminous Trống Đồng Legal Backdrop */}
        <div className="relative flex flex-1 flex-col overflow-hidden bg-gradient-to-br from-[#fdfbf5]/65 via-[#f6f8fc]/55 to-[#f1f5fb]/65">
          <div
            aria-hidden="true"
            className="vnsg-trong-dong-layer vnsg-trong-dong-backdrop-home pointer-events-none absolute inset-0 z-0 select-none"
          />

          <main className="relative z-10 grid flex-1 grid-cols-1 items-center gap-7 p-5 sm:p-8 lg:grid-cols-12 lg:gap-8 lg:p-10">
            {/* Left Column: Clean Prominent Hero Hologram Card (Framed Title + Refined Balanced Typography) */}
            <section className="lg:col-span-6">
              <div className="vnsg-hologram-card rounded-[26px] p-5 sm:p-7">
                <div className="relative z-10 space-y-4">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d9b25f]/80 bg-white/90 px-3 py-1 text-[10.5px] font-bold text-[#7a5010] shadow-sm sm:text-[11px]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#c7932e]" />
                    <span>Chuẩn Luật Giá 16/2023/QH15 • NĐ 78/2024 • Hệ Thông tư 30–42/2024/TT-BTC</span>
                  </div>

                  {/* Khung nổi bật cho "Hệ điều hành ĐỊNH GIÁ" & Slogan */}
                  <div className="vnsg-hero-title-frame rounded-[20px] px-4 py-4 sm:px-5 sm:py-5">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-2.5 h-2 w-2 rounded-tl-sm border-l-2 border-t-2 border-[#c7932e]/80"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2.5 top-2.5 h-2 w-2 rounded-tr-sm border-r-2 border-t-2 border-[#c7932e]/80"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-2.5 left-2.5 h-2 w-2 rounded-bl-sm border-b-2 border-l-2 border-[#c7932e]/80"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-2.5 right-2.5 h-2 w-2 rounded-br-sm border-b-2 border-r-2 border-[#c7932e]/80"
                    />

                    <h1 className="flex flex-wrap items-baseline gap-x-2 text-xl font-black leading-snug tracking-tight text-slate-900 sm:text-2xl lg:text-[26px]">
                      <span>Hệ điều hành</span>
                      <span className="vnsg-gold-title inline-block text-[22px] tracking-[0.04em] sm:text-[26px] lg:text-[30px]">
                        ĐỊNH GIÁ
                      </span>
                    </h1>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="vnsg-slogan-badge inline-flex items-center rounded-xl px-3.5 py-1 text-[11px] font-black uppercase tracking-[0.16em] sm:text-xs">
                        Tự Động Toàn Trình
                      </span>
                    </div>
                  </div>

                  <p className="flex items-center gap-2 text-xs font-bold leading-relaxed text-slate-700 sm:text-[13px]">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#2f6fed]" />
                    <span>Nền tảng thẩm định giá khép kín chuẩn pháp lý Việt Nam</span>
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 border-t border-white/80 pt-4">
                    <Link
                      href="/faq"
                      onClick={() => pulseStepTransition()}
                      className="vnsg-glass-pill inline-flex items-center gap-1.5 rounded-full border border-[#d9b25f]/70 px-4 py-2 text-[11.5px] font-bold text-[#7a5010] transition hover:bg-white"
                    >
                      <HelpCircle className="h-3.5 w-3.5 text-[#c7932e]" />
                      FAQ &amp; Hỏi đáp
                    </Link>
                    <Link
                      href="/verify"
                      onClick={() => pulseStepTransition()}
                      className="vnsg-cobalt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[11.5px] font-bold"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Tra cứu QR Chứng thư
                    </Link>
                  </div>
                </div>
              </div>
            </section>

            {/* Right Column: Auth Frosted Card */}
            <section className="lg:col-span-6">
              <div className="vnsg-glass-card mx-auto w-full max-w-[520px] rounded-[26px] p-6 sm:p-7">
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

              {/* MODE 1: AUTO-ROUTED TENANT LOGIN (KHÔNG CẦN NHẬP MÃ TỔ CHỨC) */}
              {mode === 'LOGIN' && (
                <form onSubmit={(e) => void handleLoginSubmit(e)} className="mt-6 space-y-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Đăng nhập hệ thống ĐỊNH GIÁ
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Hệ thống tự động nhận diện tổ chức của tài khoản và điều phối vào đúng không
                      gian làm việc theo phân quyền.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700">
                      Địa chỉ Gmail đăng nhập
                      <RequiredMark />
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
                      Mật khẩu
                      <RequiredMark />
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
                        placeholder="Nhập mật khẩu..."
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
                        <RequiredMark />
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

                  {loginGuard.captchaRequired && (
                    <AuthCaptchaBox
                      svgDataUri={loginGuard.captchaSvg}
                      answer={loginGuard.captchaAnswer}
                      loading={loginGuard.captchaLoading}
                      lockSeconds={loginGuard.lockSeconds}
                      onAnswerChange={(val) =>
                        setLoginGuard((prev) => ({ ...prev, captchaAnswer: val }))
                      }
                      onRefresh={() => void fetchCaptchaFor(setLoginGuard)}
                    />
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
                    disabled={busy || loginGuard.lockSeconds > 0}
                    className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold disabled:opacity-60"
                  >
                    <span>
                      {loginGuard.lockSeconds > 0
                        ? `Tạm khóa bảo mật (${loginGuard.lockSeconds}s)...`
                        : busy
                          ? 'Đang xác thực phân quyền...'
                          : 'Đăng nhập vào Dashboard'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('REGISTER');
                        setBanner(null);
                      }}
                      className="text-xs font-bold text-[#2f6fed] hover:underline"
                    >
                      Đăng ký Doanh nghiệp TĐG
                    </button>
                  </div>
                </form>
              )}

              {/* MODE 2: REGISTER VALUATION ENTERPRISE WITH GMAIL */}
              {mode === 'REGISTER' && (
                <form onSubmit={(e) => void handleRegisterSubmit(e)} className="mt-5 space-y-3.5">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Đăng ký Doanh nghiệp TĐG
                    </h2>
                  </div>

                  {/* MÃ SỐ THUẾ TĐG + NÚT KIỂM TRA (KHÓA 15S + KHÓA Ô KHI HỢP LỆ + PROGRESS BAR TRÊN FORM) */}
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Mã số thuế TĐG
                      <RequiredMark />
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          required
                          readOnly={taxLocked}
                          maxLength={14}
                          value={regTaxCode}
                          onChange={(e) => {
                            if (taxLocked) return;
                            const cleaned = e.target.value.replace(/[^0-9-]/g, '');
                            setRegTaxCode(cleaned);
                            if (verifiedTax && verifiedTax.taxCode !== cleaned.trim()) {
                              setVerifiedTax(null);
                            }
                          }}
                          placeholder="VD: 0312345678 hoặc 0312345678-001"
                          className={`vnsg-glass-input w-full rounded-xl py-2.5 pl-3.5 pr-8 font-mono text-xs font-bold text-slate-900 ${
                            taxLocked ? 'cursor-not-allowed bg-slate-100/85 text-slate-700' : ''
                          }`}
                        />
                        {taxLocked && (
                          <Lock className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-700" />
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={taxChecking || taxCooldownSec > 0 || taxLocked || !regTaxCode.trim()}
                        onClick={() => void handleCheckTaxCode()}
                        className="vnsg-cobalt-btn inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        {taxCooldownSec > 0 ? (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            <span>{taxCooldownSec}s</span>
                          </>
                        ) : (
                          <>
                            <Search className="h-3.5 w-3.5" />
                            <span>{taxChecking ? 'Đang kiểm...' : 'Kiểm tra'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* In-form Loading Progress Bar chuyên nghiệp khi đang kiểm tra MST & ngành TĐG */}
                    {taxChecking && (
                      <div className="mt-2.5 rounded-xl border border-[#e3c683]/80 bg-white/85 px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                          <span>Đang kiểm tra Mã số thuế &amp; lĩnh vực Thẩm định giá...</span>
                          <span className="font-mono text-[#8f6015]">{taxProgress}%</span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            style={{ width: `${taxProgress}%` }}
                            className="relative h-full rounded-full bg-gradient-to-r from-[#b8821f] via-[#e4b84d] to-[#2f6fed] transition-[width] duration-150"
                          >
                            <span className="vnsg-progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Checkbox mở khóa khi đã kiểm tra hợp lệ & đang khóa ô MST */}
                    {taxLocked && verifiedTax && (
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] font-bold text-[#7a5010]">
                        <input
                          type="checkbox"
                          checked={false}
                          onChange={(e) => handleUnlockTaxCodeCheckbox(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-amber-400 text-[#2f6fed] focus:ring-[#2f6fed]"
                        />
                        <Unlock className="h-3.5 w-3.5 text-[#c58e24]" />
                        <span>Mở khóa để đổi Mã số thuế TĐG khác</span>
                      </label>
                    )}
                  </div>

                  {/* TÊN DOANH NGHIỆP / NGÂN HÀNG — READ-ONLY TỰ ĐỘNG TẢI */}
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>
                        Tên Doanh nghiệp / Ngân hàng
                        <RequiredMark />
                      </span>
                      {verifiedTax && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Đạt chuẩn lĩnh vực TĐG
                        </span>
                      )}
                    </label>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        required
                        readOnly
                        value={verifiedTax?.companyName ?? ''}
                        placeholder="Bấm 'Kiểm tra' Mã số thuế TĐG để tải tên tổ chức..."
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
                        Họ và tên
                        <RequiredMark />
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
                        Địa chỉ Gmail (@gmail.com)
                        <RequiredMark />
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

                  {/* VAI TRÒ PHÂN QUYỀN: CHỈ 2 TÙY CHỌN GIÁM ĐỐC & PHÓ GIÁM ĐỐC */}
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Vai trò phân quyền
                      <RequiredMark />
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
                        Mật khẩu
                        <RequiredMark />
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
                        Nhập lại mật khẩu
                        <RequiredMark />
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

                  {registerGuard.captchaRequired && (
                    <AuthCaptchaBox
                      svgDataUri={registerGuard.captchaSvg}
                      answer={registerGuard.captchaAnswer}
                      loading={registerGuard.captchaLoading}
                      lockSeconds={registerGuard.lockSeconds}
                      onAnswerChange={(val) =>
                        setRegisterGuard((prev) => ({ ...prev, captchaAnswer: val }))
                      }
                      onRefresh={() => void fetchCaptchaFor(setRegisterGuard)}
                    />
                  )}

                  <button
                    type="submit"
                    disabled={busy || !verifiedTax || !taxLocked || registerGuard.lockSeconds > 0}
                    className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>
                      {registerGuard.lockSeconds > 0
                        ? `Tạm khóa bảo mật (${registerGuard.lockSeconds}s)...`
                        : busy
                          ? 'Đang đăng ký doanh nghiệp...'
                          : 'Đăng ký Doanh nghiệp'}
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
                          Địa chỉ Gmail nhận mã OTP
                          <RequiredMark />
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

                      {forgotGuard.captchaRequired && (
                        <AuthCaptchaBox
                          svgDataUri={forgotGuard.captchaSvg}
                          answer={forgotGuard.captchaAnswer}
                          loading={forgotGuard.captchaLoading}
                          lockSeconds={forgotGuard.lockSeconds}
                          onAnswerChange={(val) =>
                            setForgotGuard((prev) => ({ ...prev, captchaAnswer: val }))
                          }
                          onRefresh={() => void fetchCaptchaFor(setForgotGuard)}
                        />
                      )}

                      <button
                        type="submit"
                        disabled={busy || forgotGuard.lockSeconds > 0}
                        className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>
                          {forgotGuard.lockSeconds > 0
                            ? `Tạm khóa bảo mật (${forgotGuard.lockSeconds}s)...`
                            : busy
                              ? 'Đang gửi mã OTP...'
                              : 'Gửi mã OTP'}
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
                          Mã OTP 6 chữ số từ Gmail
                          <RequiredMark />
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
                            Mật khẩu mới
                            <RequiredMark />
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
                            Xác nhận mật khẩu mới
                            <RequiredMark />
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

                      {forgotGuard.captchaRequired && (
                        <AuthCaptchaBox
                          svgDataUri={forgotGuard.captchaSvg}
                          answer={forgotGuard.captchaAnswer}
                          loading={forgotGuard.captchaLoading}
                          lockSeconds={forgotGuard.lockSeconds}
                          onAnswerChange={(val) =>
                            setForgotGuard((prev) => ({ ...prev, captchaAnswer: val }))
                          }
                          onRefresh={() => void fetchCaptchaFor(setForgotGuard)}
                        />
                      )}

                      <button
                        type="submit"
                        disabled={busy || forgotGuard.lockSeconds > 0}
                        className="vnsg-cobalt-btn flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {forgotGuard.lockSeconds > 0
                            ? `Tạm khóa bảo mật (${forgotGuard.lockSeconds}s)...`
                            : busy
                              ? 'Đang xác thực OTP...'
                              : 'Xác thực OTP & Đặt lại mật khẩu'}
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
                          disabled={busy || forgotGuard.lockSeconds > 0}
                          onClick={(e) => void handleRequestOtp(e as unknown as FormEvent)}
                          className="font-bold text-[#2f6fed] hover:underline disabled:opacity-50"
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
    </div>
  );
}
