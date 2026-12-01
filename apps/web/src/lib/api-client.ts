import type { VnsgApiEnvelope } from '@valuos/shared-types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') ?? 'http://localhost:4000/api/v1';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

type ProgressHook = (phase: 'start' | 'end') => void;
const progressHooks = new Set<ProgressHook>();

export function registerApiProgressHook(hook: ProgressHook): () => void {
  progressHooks.add(hook);
  return () => {
    progressHooks.delete(hook);
  };
}

function notifyProgress(phase: 'start' | 'end') {
  for (const fn of progressHooks) {
    try {
      fn(phase);
    } catch {
      // ignore listener errors
    }
  }
}

export function setVnsgAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getVnsgAccessToken(): string | null {
  return inMemoryAccessToken;
}

async function silentRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const envelope = (await response.json()) as VnsgApiEnvelope<{ accessToken: string }>;
      if (envelope.success && envelope.data?.accessToken) {
        inMemoryAccessToken = envelope.data.accessToken;
        return envelope.data.accessToken;
      }
      inMemoryAccessToken = null;
      return null;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export class VnsgApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly legalRef?: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    legalRef?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'VnsgApiError';
    this.status = status;
    this.code = code;
    this.legalRef = legalRef;
    this.details = details;
  }
}

export interface VnsgRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  authenticated?: boolean;
  suppressGlobalProgress?: boolean;
}

export async function vnsgApiRequest<T>(
  path: string,
  options: VnsgRequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    idempotencyKey,
    authenticated = true,
    suppressGlobalProgress = false,
  } = options;

  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authenticated && token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    return fetch(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`, {
      method,
      credentials: 'include',
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  };

  if (!suppressGlobalProgress) notifyProgress('start');
  try {
    let res = await execute(inMemoryAccessToken);

    if (res.status === 401 && authenticated) {
      const refreshedToken = await silentRefreshAccessToken();
      if (refreshedToken) {
        res = await execute(refreshedToken);
      }
    }

    const envelope = (await res.json()) as VnsgApiEnvelope<T>;
    if (!res.ok || !envelope.success || envelope.data === null) {
      throw new VnsgApiError(
        res.status,
        envelope.error?.code ?? 'API_ERROR',
        envelope.error?.message ?? 'Yêu cầu tới máy chủ ĐỊNH GIÁ thất bại.',
        envelope.error?.legalRef,
        envelope.error?.details,
      );
    }

    return envelope.data;
  } finally {
    if (!suppressGlobalProgress) notifyProgress('end');
  }
}
