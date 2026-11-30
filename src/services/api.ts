const SESSION_TOKEN_KEY = 'meridian_session_token';

function readStoredToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
  return null;
}

let memoryToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (token) {
        window.localStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        window.localStorage.removeItem(SESSION_TOKEN_KEY);
      }
    }
  } catch {
    // ignore
  }
}

export function getAuthToken(): string | null {
  if (!memoryToken) {
    memoryToken = readStoredToken();
  }
  return memoryToken;
}

/**
 * Translates technical HTTP, network, or validation messages into clear,
 * plain-English guidance that anyone can understand without developer jargon.
 */
export function humanizeErrorMessage(status: number, rawMessage?: string, details?: any): string {
  const msg = (rawMessage || '').trim();

  // Extract friendly field-level message if Zod details are attached
  if (details && typeof details === 'object' && details.fieldErrors) {
    const entries = Object.entries(details.fieldErrors as Record<string, string[] | undefined>).filter(
      ([, arr]) => Array.isArray(arr) && arr.length > 0
    );
    if (entries.length > 0) {
      const [field, errs] = entries[0];
      const readableField = field
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/^./, (c) => c.toUpperCase())
        .trim();
      const firstErr = (errs![0] || '').toLowerCase();
      if (firstErr.includes('email')) {
        return `Please enter a valid email address in the "${readableField}" field.`;
      }
      if (firstErr.includes('at least') || firstErr.includes('too_small') || firstErr.includes('minimum')) {
        return `The "${readableField}" field is too short. Please provide a complete value.`;
      }
      if (firstErr.includes('required') || firstErr.includes('expected')) {
        return `Please fill in the "${readableField}" field before continuing.`;
      }
      return `Please check the "${readableField}" field — ${errs![0]}.`;
    }
  }

  // Filter out developer / SQL / technical strings
  const lower = msg.toLowerCase();
  if (
    !msg ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed')
  ) {
    return 'We could not connect to the platform right now. Please check your internet connection and try again.';
  }
  if (lower.includes('unexpected token') || lower.includes('json') || lower.includes('syntaxerror')) {
    return 'We received an unexpected response from the server. Please refresh the page and try again.';
  }
  if (lower.includes('sqlite') || lower.includes('constraint') || lower.includes('foreign key')) {
    return 'This action could not be saved because a related record already exists or is currently in use.';
  }
  if (lower.includes('request failed (') || lower.startsWith('http ')) {
    if (status === 401) return 'Your session has expired. Please sign in again to continue.';
    if (status === 403)
      return 'You do not have permission to view or change this section with your current role.';
    if (status === 404) return 'We could not find the record you were looking for. It may have been moved or archived.';
    if (status === 409) return 'This change conflicts with an existing record or plan limit. Please review and try again.';
    if (status === 429) return 'Too many requests were sent in a short time. Please wait a moment and try again.';
    if (status >= 500) return 'Something went wrong on our side while saving your request. Please try again shortly.';
  }

  if (status === 401 && !msg) return 'Your session has ended. Please sign in again to continue.';
  if (status === 403 && !msg)
    return 'Your current role does not have access to this workspace or action.';
  if (status === 429) return 'You have made several attempts quickly. Please pause for a few seconds and try again.';
  if (status >= 500 && !msg)
    return 'Something unexpected happened while processing your request. Please try again in a moment.';

  return msg;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(humanizeErrorMessage(status, message, details));
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      body,
    });
  } catch (err: any) {
    throw new ApiError(0, err?.message || 'Failed to fetch');
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details);
  }
  return data as T;
}

export async function downloadCsvExport(query: string, fallbackFilename: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  let res: Response;
  try {
    res = await fetch(`/api/reports/export?${query}`, { headers });
  } catch {
    throw new ApiError(0, 'Failed to fetch');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'We could not prepare your CSV report right now.' }));
    throw new ApiError(res.status, err.error || 'We could not prepare your CSV report right now.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
