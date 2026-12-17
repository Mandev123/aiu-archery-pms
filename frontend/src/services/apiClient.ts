import { useAuthStore } from '../stores/authStore';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = useAuthStore.getState().token;
  const headers = new Headers(options.headers);

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const csrf = readCookie('aiu_pms_csrf');
  if (csrf && !headers.has('x-csrf-token')) {
    headers.set('x-csrf-token', csrf);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && !path.startsWith('/auth/login')) {
    useAuthStore.getState().clearSession();
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      throw new ApiClientError(`Request failed (${response.status})`, response.status);
    }
    return undefined as T;
  }

  const payload = (await response.json()) as {
    success: boolean;
    data?: T;
    error?: { code?: string; message?: string; details?: unknown };
  };

  if (!response.ok || !payload.success) {
    throw new ApiClientError(
      payload.error?.message || `HTTP ${response.status} error`,
      response.status,
      payload.error?.code || 'API_ERROR',
      payload.error?.details
    );
  }

  return payload.data as T;
}

export async function apiDownloadBlob(path: string): Promise<{ blob: Blob; filename: string }> {
  const token = useAuthStore.getState().token;
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    let msg = `Download failed (${response.status})`;
    try {
      const json = (await response.json()) as { error?: { message?: string } };
      if (json.error?.message) msg = json.error.message;
    } catch {
      // ignore
    }
    throw new ApiClientError(msg, response.status);
  }
  const disp = response.headers.get('content-disposition') ?? '';
  const match = /filename="?([^"]+)"?/i.exec(disp);
  const filename = match?.[1] ?? 'aiu-pms-download';
  const blob = await response.blob();
  return { blob, filename };
}
