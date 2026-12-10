import type { VnsgUserRole } from '@valuos/shared-types';

export interface LiveSessionEntry {
  userId: string;
  tenantId: string;
  email: string;
  role: VnsgUserRole;
  lastPath: string;
  lastMethod: string;
  maskedIp: string;
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  requestCount: number;
}

interface HourlyTrafficBucket {
  hourKey: string; // YYYY-MM-DDTHH
  hourStartMs: number;
  totalRequests: number;
  userIds: Set<string>;
  tenantIds: Set<string>;
  nonRootRequests: number;
  nonRootUserIds: Set<string>;
  nonRootTenantIds: Set<string>;
}

const activeSessions = new Map<string, LiveSessionEntry>();
const hourlyBuckets = new Map<string, HourlyTrafficBucket>();
const ACTIVE_WINDOW_MS = 15 * 60 * 1000; // 15 phút gần nhất được tính là đang truy cập thực tế
const MAX_BUCKET_HOURS = 30;

function maskIp(rawIp?: string): string {
  if (!rawIp) return '—';
  const clean = rawIp.replace(/^::ffff:/, '').trim();
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
  }
  if (clean.includes(':')) {
    return `${clean.slice(0, 12)}:***`;
  }
  return clean.slice(0, 16);
}

export function toHourKey(tsMs: number): { key: string; startMs: number } {
  const d = new Date(tsMs);
  d.setMinutes(0, 0, 0);
  return {
    key: d.toISOString().slice(0, 13),
    startMs: d.getTime(),
  };
}

export function recordAuthenticatedTrafficHit(input: {
  userId: string;
  tenantId: string;
  email: string;
  role: VnsgUserRole;
  path: string;
  method: string;
  ip?: string;
}): void {
  const now = Date.now();
  const prev = activeSessions.get(input.userId);
  activeSessions.set(input.userId, {
    userId: input.userId,
    tenantId: input.tenantId,
    email: input.email,
    role: input.role,
    lastPath: input.path,
    lastMethod: input.method,
    maskedIp: maskIp(input.ip),
    firstSeenAtMs: prev?.firstSeenAtMs ?? now,
    lastSeenAtMs: now,
    requestCount: (prev?.requestCount ?? 0) + 1,
  });

  const { key, startMs } = toHourKey(now);
  let bucket = hourlyBuckets.get(key);
  if (!bucket) {
    bucket = {
      hourKey: key,
      hourStartMs: startMs,
      totalRequests: 0,
      userIds: new Set<string>(),
      tenantIds: new Set<string>(),
      nonRootRequests: 0,
      nonRootUserIds: new Set<string>(),
      nonRootTenantIds: new Set<string>(),
    };
    hourlyBuckets.set(key, bucket);
  }

  bucket.totalRequests += 1;
  bucket.userIds.add(input.userId);
  bucket.tenantIds.add(input.tenantId);

  if (input.role !== 'ROOT_ADMIN') {
    bucket.nonRootRequests += 1;
    bucket.nonRootUserIds.add(input.userId);
    bucket.nonRootTenantIds.add(input.tenantId);
  }

  // Dọn dẹp các bucket cũ quá 30 giờ & session quá hạn
  if (hourlyBuckets.size > MAX_BUCKET_HOURS) {
    const cutoff = now - MAX_BUCKET_HOURS * 3600 * 1000;
    for (const [k, b] of hourlyBuckets.entries()) {
      if (b.hourStartMs < cutoff) hourlyBuckets.delete(k);
    }
  }
  if (activeSessions.size > 500) {
    const sessionCutoff = now - ACTIVE_WINDOW_MS * 2;
    for (const [uid, s] of activeSessions.entries()) {
      if (s.lastSeenAtMs < sessionCutoff) activeSessions.delete(uid);
    }
  }
}

export function getLiveTrafficSnapshot(excludeRootAdmin: boolean): {
  activeSessions: LiveSessionEntry[];
  hourlyBuckets: Map<string, { requests: number; userIds: Set<string>; tenantIds: Set<string> }>;
} {
  const now = Date.now();
  const cutoff = now - ACTIVE_WINDOW_MS;

  const live: LiveSessionEntry[] = [];
  for (const s of activeSessions.values()) {
    if (s.lastSeenAtMs < cutoff) continue;
    if (excludeRootAdmin && s.role === 'ROOT_ADMIN') continue;
    live.push(s);
  }
  live.sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);

  const bucketsOut = new Map<string, { requests: number; userIds: Set<string>; tenantIds: Set<string> }>();
  for (const [k, b] of hourlyBuckets.entries()) {
    bucketsOut.set(k, {
      requests: excludeRootAdmin ? b.nonRootRequests : b.totalRequests,
      userIds: new Set(excludeRootAdmin ? b.nonRootUserIds : b.userIds),
      tenantIds: new Set(excludeRootAdmin ? b.nonRootTenantIds : b.tenantIds),
    });
  }

  return { activeSessions: live, hourlyBuckets: bucketsOut };
}
