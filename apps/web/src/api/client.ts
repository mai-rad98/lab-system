import type { AuthResponse } from '@lab/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let onSessionLost: (() => void) | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;

export const tokenStore = {
  set(token: string | null) {
    accessToken = token;
  },
  onSessionLost(fn: () => void) {
    onSessionLost = fn;
  },
};

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? res.statusText, e.details);
  }
  return body as T;
}

/** Exchanges the httpOnly refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((res) => (res.ok ? parse<AuthResponse>(res) : null))
    .then((session) => {
      accessToken = session?.accessToken ?? null;
      return session;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, ...rest } = init;
  const doFetch = () => {
    const headers = new Headers(rest.headers);
    if (json !== undefined) headers.set('Content-Type', 'application/json');
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(`/api${path}`, {
      ...rest,
      headers,
      credentials: 'include',
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  };

  let res = await doFetch();
  // Access tokens are short-lived: refresh once and retry.
  if (res.status === 401 && accessToken && !path.startsWith('/auth/')) {
    const session = await refreshSession();
    if (session) res = await doFetch();
    else onSessionLost?.();
  }
  return parse<T>(res);
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}
