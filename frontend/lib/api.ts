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

// --- M2: Tracker (projects, issues, board, comments, labels) ---

export type IssueStatus = 'todo' | 'in_progress' | 'in_review' | 'done';
export type IssuePriority = 'low' | 'medium' | 'high' | 'urgent';

/** Board columns in display order — mirrors the backend workflow (FR-CORE-3). */
export const BOARD_COLUMNS: { status: IssueStatus; label: string }[] = [
  { status: 'todo', label: 'Todo' },
  { status: 'in_progress', label: 'In Progress' },
  { status: 'in_review', label: 'In Review' },
  { status: 'done', label: 'Done' },
];

export interface Project {
  id: string;
  orgId: string;
  teamId: string;
  name: string;
  key: string;
  description: string | null;
  createdAt: string;
}

export interface Label {
  id: string;
  orgId: string;
  name: string;
  color: string;
}

/** Join row as returned by the API (issue.labels[].label is the Label). */
export interface IssueLabelLink {
  id: string;
  labelId: string;
  label: Label;
}

export interface Issue {
  id: string;
  orgId: string;
  projectId: string;
  title: string;
  description: string | null;
  descriptionVersion: number;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId: string | null;
  dueDate: string | null;
  position: number;
  createdById: string;
  labels?: IssueLabelLink[];
  createdAt: string;
  updatedAt: string;
}

export interface Comment {
  id: string;
  issueId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  issueId: string;
  actorId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export const projectsApi = {
  list: () => request<Project[]>('/projects', { auth: true }),
  get: (id: string) => request<Project>(`/projects/${id}`, { auth: true }),
  create: (input: { name: string; key: string; teamId: string; description?: string }) =>
    request<Project>('/projects', { method: 'POST', body: input, auth: true }),
  remove: (id: string) =>
    request<void>(`/projects/${id}`, { method: 'DELETE', auth: true }),
};

export const labelsApi = {
  list: () => request<Label[]>('/labels', { auth: true }),
  create: (name: string, color?: string) =>
    request<Label>('/labels', { method: 'POST', body: { name, color }, auth: true }),
  remove: (id: string) =>
    request<void>(`/labels/${id}`, { method: 'DELETE', auth: true }),
};

export interface IssueQuery {
  projectId?: string;
  status?: IssueStatus;
  priority?: IssuePriority;
  assigneeId?: string;
  labelId?: string;
  q?: string;
}

export const issuesApi = {
  list: (query: IssueQuery = {}) => {
    const qs = new URLSearchParams(
      Object.entries(query).filter(([, v]) => v) as [string, string][],
    ).toString();
    return request<Issue[]>(`/issues${qs ? `?${qs}` : ''}`, { auth: true });
  },
  get: (id: string) => request<Issue>(`/issues/${id}`, { auth: true }),
  create: (input: {
    projectId: string;
    title: string;
    description?: string;
    status?: IssueStatus;
    priority?: IssuePriority;
    assigneeId?: string;
    labelIds?: string[];
  }) => request<Issue>('/issues', { method: 'POST', body: input, auth: true }),
  update: (
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      status: IssueStatus;
      priority: IssuePriority;
      assigneeId: string | null;
    }>,
  ) => request<Issue>(`/issues/${id}`, { method: 'PATCH', body: patch, auth: true }),
  move: (id: string, status: IssueStatus, position: number) =>
    request<Issue>(`/issues/${id}/move`, {
      method: 'PATCH',
      body: { status, position },
      auth: true,
    }),
  editDescription: (id: string, body: string, baseVersion: number) =>
    request<Issue>(`/issues/${id}/description`, {
      method: 'PATCH',
      body: { body, baseVersion },
      auth: true,
    }),
  remove: (id: string) =>
    request<void>(`/issues/${id}`, { method: 'DELETE', auth: true }),
  activity: (id: string) =>
    request<Activity[]>(`/issues/${id}/activity`, { auth: true }),
};

// --- M4: Notifications ---

export interface Notification {
  id: string;
  type: 'assigned' | 'status' | 'mention';
  issueId: string | null;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export const notificationsApi = {
  list: () => request<Notification[]>('/notifications', { auth: true }),
  unreadCount: () =>
    request<{ count: number }>('/notifications/unread-count', { auth: true }),
  markRead: (id: string) =>
    request<Notification>(`/notifications/${id}/read`, {
      method: 'PATCH',
      auth: true,
    }),
  markAllRead: () =>
    request<void>('/notifications/read-all', { method: 'POST', auth: true }),
};

export const commentsApi = {
  list: (issueId: string) =>
    request<Comment[]>(`/issues/${issueId}/comments`, { auth: true }),
  create: (issueId: string, body: string) =>
    request<Comment>(`/issues/${issueId}/comments`, {
      method: 'POST',
      body: { body },
      auth: true,
    }),
};
