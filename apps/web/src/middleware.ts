import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_EDGE_PREFIXES = ['/app', '/workspace', '/admin'];
const NOINDEX_PREFIXES = [
  '/app',
  '/workspace',
  '/admin',
  '/dashboard',
  '/cases',
  '/survey',
  '/portal',
  '/verify/',
];

const BLOCKED_SCRAPER_AGENTS = [
  'scrapy',
  'sqlmap',
  'nikto',
  'masscan',
  'gobuster',
  'dirbuster',
  'nmap',
  'zgrab',
];

const VERIFY_RATE_LIMIT_MAX_PER_MIN = 20;
const verifyBuckets = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return req.headers.get('x-real-ip') ?? 'unknown';
}

function isVerifyRateLimited(ip: string): boolean {
  const now = Date.now();
  const existing = (verifyBuckets.get(ip) ?? []).filter((ts) => now - ts <= 60_000);
  existing.push(now);
  verifyBuckets.set(ip, existing);
  if (verifyBuckets.size > 5000) {
    for (const [key, list] of verifyBuckets.entries()) {
      if (list.length === 0 || now - list[list.length - 1] > 60_000) {
        verifyBuckets.delete(key);
      }
    }
  }
  return existing.length > VERIFY_RATE_LIMIT_MAX_PER_MIN;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const userAgent = (req.headers.get('user-agent') ?? '').toLowerCase();

  // 1. Chặn ngay các công cụ quét/cào lỗ hổng tại tầng Vercel Edge
  if (BLOCKED_SCRAPER_AGENTS.some((bot) => userAgent.includes(bot))) {
    return new NextResponse(
      JSON.stringify({
        success: false,
        error: { code: 'EDGE_SCRAPER_BLOCKED', message: 'Access denied by VALUOS-VN Edge Shield.' },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
  }

  // 2. Chống brute-force quét dò mã Chứng thư trên /verify/[code]
  if (pathname.startsWith('/verify/')) {
    const ip = getClientIp(req);
    if (isVerifyRateLimited(ip)) {
      return new NextResponse(
        JSON.stringify({
          success: false,
          error: {
            code: 'QR_VERIFY_RATE_LIMITED',
            message: 'Vượt quá 20 lượt tra cứu Chứng thư/phút. Vui lòng thử lại sau 60 giây.',
          },
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '60',
            'X-Robots-Tag': 'noindex, nofollow, noarchive',
          },
        },
      );
    }
  }

  // 3. Bảo vệ tuyến nội bộ /app/*, /workspace/*, /admin/* ngay tại tầng Edge
  const isProtected = PROTECTED_EDGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isProtected) {
    const hasRefreshCookie = Boolean(req.cookies.get('vnsg_refresh_token')?.value);
    const hasSessionCookie = Boolean(req.cookies.get('vnsg_session')?.value);
    const hasBearer = Boolean(req.headers.get('authorization')?.startsWith('Bearer '));
    if (!hasRefreshCookie && !hasSessionCookie && !hasBearer) {
      const loginRedirect = new URL('/?auth=required', req.url);
      return NextResponse.redirect(loginRedirect);
    }
  }

  const res = NextResponse.next();

  // 4. Ép header X-Robots-Tag cho mọi vùng nội bộ & tài liệu riêng tư
  if (NOINDEX_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.headers.set('Cache-Control', 'private, no-store, max-age=0');
  }

  // 5. Permissions-Policy riêng cho /survey/* (chỉ mở camera & GPS tại đúng trang khảo sát)
  if (pathname.startsWith('/survey/')) {
    res.headers.set('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  }

  return res;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json).*)',
  ],
};
