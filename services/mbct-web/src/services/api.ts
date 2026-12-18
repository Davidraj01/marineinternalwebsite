import type { AuthResponse, ChatLanguage, MediaRecord, UploadResult } from '../types/media';

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

export type Role = 'Administrator' | 'Management';
export type AuthUser = {
  userId: string;
  name: string;
  roles: string[];
};

export const ADMIN_ROLES: Role[] = ['Administrator'];
export const STAFF_ROLES: Role[] = ['Management', 'Administrator'];

export function hasAnyRole(user: AuthUser | null, roles: Role[]): boolean {
  return Boolean(user && roles.some((role) => user.roles.includes(role)));
}

export function signInUrlFor(redirect = '/'): string {
  return `/.auth/login/local?post_login_redirect_uri=${encodeURIComponent(redirect)}`;
}

export const signInUrl = signInUrlFor('/');

export function getApiUrl(path: string, baseUrl: string = rawApiBaseUrl): string {
  return `${baseUrl.replace(/\/$/, '')}${path}`;
}

export async function responseError(response: Response): Promise<string> {
  const body = await response.text();
  if (body) {
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string }; message?: string };
      return parsed.error?.message ?? parsed.message ?? body;
    } catch {
      return body;
    }
  }
  return `${response.status} ${response.statusText}`;
}

export async function fetchApiHealth(): Promise<{ status: 'ok' | 'degraded'; database: string }> {
  const response = await fetch(getApiUrl('/health'), { credentials: 'include' });
  const data = (await response.json()) as {
    status?: 'ok' | 'degraded';
    checks?: { database?: string };
  };
  return {
    status: response.ok && data.status === 'ok' ? 'ok' : 'degraded',
    database: data.checks?.database ?? 'unknown',
  };
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetch('/.auth/me', { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Could not check sign-in status (${response.status}).`);
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  const principal = (await response.json()) as AuthResponse;
  const user = principal.clientPrincipal ?? principal;
  if (!user.userId) {
    return null;
  }
  return {
    userId: user.userId,
    name: user.userDetails?.trim() || 'Team member',
    roles: Array.isArray(user.userRoles) ? user.userRoles : [],
  };
}

export async function fetchMediaRecords(signal?: AbortSignal): Promise<MediaRecord[]> {
  const response = await fetch(getApiUrl('/media'), { credentials: 'include', signal });
  if (!response.ok) {
    throw new Error(await responseError(response));
  }
  const data = (await response.json()) as { items?: MediaRecord[] };
  if (!Array.isArray(data.items)) {
    throw new Error('The media API returned an invalid response.');
  }
  return data.items;
}

export async function uploadBulkMedia(formData: FormData): Promise<UploadResult[]> {
  const response = await fetch(getApiUrl('/media/bulk'), {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });
  if (!response.ok && response.status !== 207) {
    throw new Error(await responseError(response));
  }
  const body = (await response.json()) as { results?: UploadResult[] };
  if (!Array.isArray(body.results)) {
    throw new Error('The upload API returned an invalid response.');
  }
  return body.results;
}

export async function updateMediaRecord(
  mediaId: number,
  updates: {
    species_id: number;
    caption: string;
    photographer: string | null;
    license: string | null;
    source_url: string | null;
  },
): Promise<void> {
  const response = await fetch(getApiUrl(`/media?media_id=${mediaId}`), {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!response.ok) {
    throw new Error(await responseError(response));
  }
}

export async function uploadMediaThumbnail(mediaId: number, file: File): Promise<void> {
  const formData = new FormData();
  formData.append('thumbnail', file);
  const response = await fetch(getApiUrl(`/media/thumbnail?media_id=${mediaId}`), {
    method: 'PUT',
    credentials: 'include',
    body: formData,
  });
  if (!response.ok) {
    throw new Error(await responseError(response));
  }
}

export async function sendAiChatMessage(message: string, language: ChatLanguage): Promise<string> {
  const response = await fetch(getApiUrl('/ai/chat'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, language }),
  });
  if (!response.ok) {
    throw new Error(await responseError(response));
  }
  const data = (await response.json()) as { response?: string };
  if (!data.response) {
    throw new Error('The assistant returned an empty response.');
  }
  return data.response;
}
