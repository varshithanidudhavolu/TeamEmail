import type {
  AuthStatusResponse,
  CancelScheduledEmailResponse,
  DraftPayload,
  DraftResponse,
  EmailListResponse,
  HistoryFilter,
  InboxFilter,
  InboxListResponse,
  InboxMessageDetail,
  LoginResponse,
  ScheduleEmailPayload,
  ScheduleEmailResponse,
  ScheduledEmailListResponse,
  SendEmailPayload,
  SendEmailResponse,
} from '../types/mail';

export const DEFAULT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  'http://localhost:8000';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Backend URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend URL must start with http:// or https://.');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    token?: string;
    body?: unknown;
    onUnauthorized?: () => void;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      `Unable to reach the FastAPI backend at ${baseUrl}. Confirm uvicorn is running and CORS allows this origin.`,
      0,
    );
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (response.status === 401 && options.onUnauthorized) {
    options.onUnauthorized();
  }

  if (!response.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.message === 'string'
          ? data.message
          : `Request failed with status ${response.status}.`;
    throw new ApiError(detail, response.status);
  }

  return data as unknown as T;
}

export function getAuthStatus(baseUrl: string): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>(baseUrl, '/api/auth/status');
}

export function setupWorkspacePassword(
  baseUrl: string,
  password: string,
): Promise<LoginResponse> {
  return requestJson<LoginResponse>(baseUrl, '/api/auth/setup', {
    method: 'POST',
    body: { password },
  });
}

export function loginWorkspace(
  baseUrl: string,
  password: string,
): Promise<LoginResponse> {
  return requestJson<LoginResponse>(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { password },
  });
}

export function generateDraft(
  baseUrl: string,
  token: string,
  payload: DraftPayload,
  onUnauthorized: () => void,
): Promise<DraftResponse> {
  return requestJson<DraftResponse>(baseUrl, '/api/emails/draft', {
    method: 'POST',
    token,
    body: payload,
    onUnauthorized,
  });
}

export function sendEmail(
  baseUrl: string,
  token: string,
  payload: SendEmailPayload,
  onUnauthorized: () => void,
): Promise<SendEmailResponse> {
  return requestJson<SendEmailResponse>(baseUrl, '/api/emails/send', {
    method: 'POST',
    token,
    body: payload,
    onUnauthorized,
  });
}

export function scheduleEmail(
  baseUrl: string,
  token: string,
  payload: ScheduleEmailPayload,
  onUnauthorized: () => void,
): Promise<ScheduleEmailResponse> {
  return requestJson<ScheduleEmailResponse>(baseUrl, '/api/emails/schedule', {
    method: 'POST',
    token,
    body: payload,
    onUnauthorized,
  });
}

export function fetchScheduledEmails(
  baseUrl: string,
  token: string,
  onUnauthorized: () => void,
): Promise<ScheduledEmailListResponse> {
  return requestJson<ScheduledEmailListResponse>(baseUrl, '/api/emails/scheduled', {
    token,
    onUnauthorized,
  });
}

export function cancelScheduledEmail(
  baseUrl: string,
  token: string,
  emailId: number,
  onUnauthorized: () => void,
): Promise<CancelScheduledEmailResponse> {
  return requestJson<CancelScheduledEmailResponse>(
    baseUrl,
    `/api/emails/scheduled/${emailId}`,
    {
      method: 'DELETE',
      token,
      onUnauthorized,
    },
  );
}

export function fetchInbox(
  baseUrl: string,
  token: string,
  params: { filter: InboxFilter; search?: string; limit?: number },
  onUnauthorized: () => void,
): Promise<InboxListResponse> {
  const qs = new URLSearchParams({
    filter: params.filter,
    limit: String(params.limit ?? 30),
  });
  if (params.search?.trim()) qs.set('search', params.search.trim());

  return requestJson<InboxListResponse>(baseUrl, `/api/inbox?${qs.toString()}`, {
    token,
    onUnauthorized,
  });
}

export function fetchInboxDetail(
  baseUrl: string,
  token: string,
  uid: string,
  markRead: boolean,
  onUnauthorized: () => void,
): Promise<InboxMessageDetail> {
  const qs = new URLSearchParams({ mark_read: String(markRead) });
  return requestJson<InboxMessageDetail>(
    baseUrl,
    `/api/inbox/${encodeURIComponent(uid)}?${qs.toString()}`,
    {
      token,
      onUnauthorized,
    },
  );
}

export function toggleMessageRead(
  baseUrl: string,
  token: string,
  uid: string,
  isRead: boolean,
  onUnauthorized: () => void,
): Promise<{ uid: string; is_read: boolean }> {
  const endpoint = isRead ? 'read' : 'unread';
  return requestJson<{ uid: string; is_read: boolean }>(
    baseUrl,
    `/api/inbox/${encodeURIComponent(uid)}/${endpoint}`,
    {
      method: 'POST',
      token,
      onUnauthorized,
    },
  );
}

export function fetchSentEmails(
  baseUrl: string,
  token: string,
  search: string,
  onUnauthorized: () => void,
): Promise<EmailListResponse> {
  const qs = new URLSearchParams();
  if (search.trim()) qs.set('search', search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return requestJson<EmailListResponse>(baseUrl, `/api/emails/sent${suffix}`, {
    token,
    onUnauthorized,
  });
}

export function fetchEmailHistory(
  baseUrl: string,
  token: string,
  filter: HistoryFilter,
  search: string,
  onUnauthorized: () => void,
): Promise<EmailListResponse> {
  const qs = new URLSearchParams({ status: filter });
  if (search.trim()) qs.set('search', search.trim());

  return requestJson<EmailListResponse>(baseUrl, `/api/emails/history?${qs.toString()}`, {
    token,
    onUnauthorized,
  });
}

export function formatTimestamp(isoString: string): string {
  if (!isoString) return '—';

  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}