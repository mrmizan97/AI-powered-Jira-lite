export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** Versioned base for domain endpoints (health/metrics are version-neutral). */
const V1 = `${API_URL}/v1`;

// --- Shared types ---

export interface HealthResponse {
  status: string;
  info?: Record<string, { status: string }>;
}

export type Role = 'owner' | 'admin' | 'member';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  org: { id: string; name: string; slug: string };
}

export interface Team {
  id: string;
  orgId: string;
  name: string;
  parentId: string | null;
  createdAt: string;
}

/** Error shape mirrors the backend's ErrorEnvelope (FR-API-2). */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// --- M0: server-side health probe ---

/** Server-side fetch of the backend health endpoint (M0 connectivity check). */
export async function getBackendHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`${API_URL}/health`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

// --- Token storage (browser only) ---

const ACCESS_KEY = 'fb.accessToken';
const REFRESH_KEY = 'fb.refreshToken';

export const tokenStore = {
  get access() {
    return typeof window === 'undefined'
      ? null
      : window.localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    return typeof window === 'undefined'
      ? null
      : window.localStorage.getItem(REFRESH_KEY);
  },
  set(tokens: AuthTokens) {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  },
  clear() {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
};

// --- Low-level request helper ---

async function parse<T>(res: Response): Promise<T> {
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } })
      ?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'ERROR',
      err?.message ?? res.statusText,
    );
  }
  return body as T;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Attach the access token and transparently refresh on 401. */
  auth?: boolean;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const doFetch = (token: string | null) =>
    fetch(`${V1}${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.auth && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

  let res = await doFetch(opts.auth ? tokenStore.access : null);

  // One transparent refresh attempt on an expired access token.
  if (res.status === 401 && opts.auth && tokenStore.refresh) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await doFetch(tokenStore.access);
    }
  }
  return parse<T>(res);
}

async function tryRefresh(): Promise<boolean> {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${V1}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      tokenStore.clear();
      return false;
    }
    tokenStore.set((await res.json()) as AuthTokens);
    return true;
  } catch {
    return false;
  }
}

// --- Auth API ---

export const authApi = {
  async signup(input: {
    email: string;
    password: string;
    name: string;
    orgName: string;
  }): Promise<AuthTokens> {
    const tokens = await request<AuthTokens>('/auth/signup', {
      method: 'POST',
      body: input,
    });
    tokenStore.set(tokens);
    return tokens;
  },

  async login(input: {
    email: string;
    password: string;
    orgId?: string;
  }): Promise<AuthTokens> {
    const tokens = await request<AuthTokens>('/auth/login', {
      method: 'POST',
      body: input,
    });
    tokenStore.set(tokens);
    return tokens;
  },

  async logout(): Promise<void> {
    const refreshToken = tokenStore.refresh;
    if (refreshToken) {
      await request<void>('/auth/logout', {
        method: 'POST',
        body: { refreshToken },
      }).catch(() => undefined);
    }
    tokenStore.clear();
  },

  me(): Promise<CurrentUser> {
    return request<CurrentUser>('/auth/me', { auth: true });
  },

  acceptInvite(input: {
    token: string;
    name?: string;
    password?: string;
  }): Promise<AuthTokens> {
    return request<AuthTokens>('/invites/accept', {
      method: 'POST',
      body: input,
    }).then((tokens) => {
      tokenStore.set(tokens);
      return tokens;
    });
  },
};

// --- Identity API (org-scoped; requires auth) ---

export const orgsApi = {
  current: () => request<CurrentUser['org']>('/orgs/current', { auth: true }),
  rename: (name: string) =>
    request<CurrentUser['org']>('/orgs/current', {
      method: 'PATCH',
      body: { name },
      auth: true,
    }),
};

export interface Member {
  id: string;
  orgId: string;
  role: Role;
  user: { id: string; email: string; name: string };
}

export const membersApi = {
  list: () => request<Member[]>('/members', { auth: true }),
  updateRole: (membershipId: string, role: Role) =>
    request<Member>(`/members/${membershipId}/role`, {
      method: 'PATCH',
      body: { role },
      auth: true,
    }),
  remove: (membershipId: string) =>
    request<void>(`/members/${membershipId}`, {
      method: 'DELETE',
      auth: true,
    }),
};

export const teamsApi = {
  list: () => request<Team[]>('/teams', { auth: true }),
  get: (id: string) => request<Team>(`/teams/${id}`, { auth: true }),
  create: (name: string, parentId?: string) =>
    request<Team>('/teams', {
      method: 'POST',
      body: { name, parentId },
      auth: true,
    }),
  remove: (id: string) =>
    request<void>(`/teams/${id}`, { method: 'DELETE', auth: true }),
};

export interface Invite {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  token?: string;
}

export const invitesApi = {
  list: () => request<Invite[]>('/invites', { auth: true }),
  create: (email: string, role: Role = 'member') =>
    request<Invite>('/invites', {
      method: 'POST',
      body: { email, role },
      auth: true,
    }),
  revoke: (id: string) =>
    request<void>(`/invites/${id}`, { method: 'DELETE', auth: true }),
};
