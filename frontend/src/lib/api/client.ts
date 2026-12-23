// ============================================================
// SIMPRO - Core API Client for Golang Backend
// ============================================================

import type { ApiResponse, ApiErrorResponse, AuthResponse } from '@/lib/types/api';

export function resolveApiBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/$/, '');

  if (typeof window === 'undefined') {
    if (!configured || configured === '/api/v1') {
      return 'http://127.0.0.1:8080/api/v1';
    }
    return configured;
  }

  if (!configured || configured === '/api/v1') {
    return '/api/v1';
  }

  // Jika browser diakses melalui IP LAN / smartphone (bukan localhost), hindari memanggil localhost milik HP
  const host = window.location.hostname;
  const isLocalBrowser = host === 'localhost' || host === '127.0.0.1';
  const pointsToLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configured);
  if (!isLocalBrowser && pointsToLocalhost) {
    return '/api/v1';
  }

  return configured;
}

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
const TOKEN_KEY = 'simpro_auth_token';
const REFRESH_TOKEN_KEY = 'simpro_refresh_token';
const TOKEN_ROLE_KEY = 'simpro_token_role';
const ACTIVE_ROLE_KEY = 'simpro_active_role';

/**
 * Custom Error class for API call failures
 */
export class ApiError extends Error {
  status: number;
  code?: string;
  errors?: Record<string, string[] | string>;

  constructor(status: number, message: string, errors?: Record<string, string[] | string>, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

/**
 * Token & Active Role Storage Helpers (Browser-safe)
 */
export const tokenStorage = {
  getAccessToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
  },
  setAccessToken: (token: string): void => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TOKEN_KEY, token);
  },
  getRefreshToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  },
  setRefreshToken: (token: string): void => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(REFRESH_TOKEN_KEY, token);
  },
  getTokenRole: (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_ROLE_KEY);
  },
  setTokenRole: (role: string): void => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TOKEN_ROLE_KEY, role);
  },
  getActiveRole: (): string | null => {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(ACTIVE_ROLE_KEY) || localStorage.getItem(ACTIVE_ROLE_KEY);
  },
  setActiveRole: (role: string): void => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(ACTIVE_ROLE_KEY, role);
    localStorage.setItem(ACTIVE_ROLE_KEY, role);
  },
  clearTokens: (): void => {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(TOKEN_ROLE_KEY);
  },
};

const inflightRoleRequests = new Map<string, Promise<AuthResponse | null>>();
let inflightRefreshRequest: Promise<string | null> | null = null;

/**
 * Refresh expired access token using refresh_token (POST /api/v1/auth/refresh).
 * Uses a shared inflight promise so concurrent 401 responses only trigger one refresh call.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  if (inflightRefreshRequest) {
    return inflightRefreshRequest;
  }

  inflightRefreshRequest = (async (): Promise<string | null> => {
    try {
      const response = await fetch(`${resolveApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!response.ok) {
        tokenStorage.clearTokens();
        return null;
      }

      const json = (await response.json()) as ApiResponse<AuthResponse>;
      const newAccessToken = json?.data?.tokens?.access_token || json?.data?.token;
      const newRefreshToken = json?.data?.tokens?.refresh_token || json?.data?.refresh_token;

      if (!newAccessToken) {
        return null;
      }

      tokenStorage.setAccessToken(newAccessToken);
      if (newRefreshToken) {
        tokenStorage.setRefreshToken(newRefreshToken);
      }

      const activeRole = json?.data?.user?.active_role || tokenStorage.getActiveRole();
      if (activeRole) {
        tokenStorage.setTokenRole(activeRole);
      }

      return newAccessToken;
    } catch {
      return null;
    } finally {
      inflightRefreshRequest = null;
    }
  })();

  return inflightRefreshRequest;
}

/**
 * Mint or synchronize a backend JWT session matching the active UI role
 * without requiring a login screen (calls POST /api/v1/auth/role-session).
 */
export async function ensureRoleSessionData(
  role?: string,
  forceRefresh = false
): Promise<AuthResponse | null> {
  if (typeof window === 'undefined') return null;

  const targetRole = role || tokenStorage.getActiveRole() || 'KAPRODI';
  if (targetRole === 'MITRA' || targetRole === 'MITRA_EKSTERNAL') {
    return null;
  }
  const existingToken = tokenStorage.getAccessToken();
  const existingTokenRole = tokenStorage.getTokenRole();

  if (!forceRefresh && existingToken && existingTokenRole === targetRole) {
    return null;
  }

  const inflight = inflightRoleRequests.get(targetRole);
  if (inflight) {
    return inflight;
  }

  const requestPromise = (async (): Promise<AuthResponse | null> => {
    try {
      const response = await fetch(`${resolveApiBaseUrl()}/auth/role-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ role: targetRole }),
      });

      if (!response.ok) return null;
      const json = (await response.json()) as ApiResponse<AuthResponse>;
      const accessToken = json?.data?.tokens?.access_token || json?.data?.token;
      if (accessToken) {
        tokenStorage.setAccessToken(accessToken);
        tokenStorage.setTokenRole(targetRole);
        const refreshToken = json?.data?.tokens?.refresh_token || json?.data?.refresh_token;
        if (refreshToken) {
          tokenStorage.setRefreshToken(refreshToken);
        }
        return json.data;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightRoleRequests.delete(targetRole);
    }
  })();

  inflightRoleRequests.set(targetRole, requestPromise);
  return requestPromise;
}

export async function ensureRoleSessionToken(
  role?: string,
  forceRefresh = false
): Promise<string | null> {
  const targetRole = role || tokenStorage.getActiveRole() || 'KAPRODI';
  if (!forceRefresh) {
    const existingToken = tokenStorage.getAccessToken();
    const existingTokenRole = tokenStorage.getTokenRole();
    if (existingToken && existingTokenRole === targetRole) {
      return existingToken;
    }
  }
  await ensureRoleSessionData(targetRole, forceRefresh);
  return tokenStorage.getAccessToken();
}

/**
 * Request Options interface
 */
export interface RequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, unknown>;
  body?: unknown;
  timeout?: number;
  requiresAuth?: boolean;
  _retried?: boolean;
}

/**
 * Serialize query parameters into URL search string
 */
function buildQueryString(params?: Record<string, unknown>): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  });

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

/**
 * Core HTTP Request Function to Golang Backend
 */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<ApiResponse<T>> {
  const timeoutMs = options.timeout || Number(process.env.NEXT_PUBLIC_API_TIMEOUT) || 15000;
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const isAuthBypassEndpoint =
    normalizedEndpoint === '/auth/role-session' || normalizedEndpoint === '/auth/refresh';
  const requiresAuth = options.requiresAuth !== false && !isAuthBypassEndpoint;

  const queryString = buildQueryString(options.params);
  const url = `${resolveApiBaseUrl()}${normalizedEndpoint}${queryString}`;

  const headers = new Headers(options.headers || {});

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Automatically synchronize Bearer Auth Token with active role
  if (requiresAuth && !headers.has('Authorization')) {
    const activeRole = tokenStorage.getActiveRole() || 'KAPRODI';
    let token = tokenStorage.getAccessToken();
    const tokenRole = tokenStorage.getTokenRole();

    if (!token || tokenRole !== activeRole) {
      token = await ensureRoleSessionToken(activeRole);
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
      body: isFormData
        ? (options.body as FormData)
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });

    clearTimeout(timeoutId);

    // Auto-recover expired/invalid token once via /auth/refresh, then fallback to role-session
    const activeRole = tokenStorage.getActiveRole() || 'KAPRODI';
    const isStaleRole403 = response.status === 403 && tokenStorage.getTokenRole() !== activeRole;
    if ((response.status === 401 || isStaleRole403) && requiresAuth && !options._retried) {
      let freshToken: string | null = null;
      if (response.status === 401 && !isStaleRole403) {
        freshToken = await refreshAccessToken();
      }
      if (!freshToken) {
        freshToken = await ensureRoleSessionToken(activeRole, true);
      }
      if (freshToken) {
        const retryHeaders = new Headers(options.headers || {});
        retryHeaders.delete('Authorization');
        return apiRequest<T>(endpoint, {
          ...options,
          headers: retryHeaders,
          _retried: true,
        });
      }
    }

    if (response.status === 204) {
      return {
        success: true,
        message: 'No content',
        data: null as unknown as T,
      };
    }

    let json: ApiResponse<T> | ApiErrorResponse;
    try {
      json = await response.json();
    } catch {
      if (!response.ok) {
        throw new ApiError(response.status, `HTTP Error ${response.status}: ${response.statusText}`);
      }
      return {
        success: true,
        message: 'OK',
        data: null as unknown as T,
      };
    }

    if (!response.ok) {
      const errorJson = json as ApiErrorResponse;
      const errMessage =
        errorJson.error?.message ||
        errorJson.message ||
        `Request failed with status ${response.status}`;
      const errCode = errorJson.error?.code || errorJson.code;
      throw new ApiError(
        response.status,
        errMessage,
        errorJson.errors,
        errCode
      );
    }

    return json as ApiResponse<T>;
  } catch (err: unknown) {
    clearTimeout(timeoutId);

    if (err instanceof ApiError) {
      throw err;
    }

    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(408, `Permintaan batas waktu (timeout) setelah ${timeoutMs}ms.`);
    }

    const message =
      err instanceof Error
        ? err.message
        : 'Terjadi kesalahan jaringan atau server backend Golang tidak aktif.';
    throw new ApiError(0, message);
  }
}

/**
 * Convenient API Client Wrapper methods
 */
export const apiClient = {
  get<T>(endpoint: string, options?: Omit<RequestOptions, 'method' | 'body'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'GET' });
  },

  post<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'POST', body });
  },

  put<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'PUT', body });
  },

  patch<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'PATCH', body });
  },

  delete<T>(endpoint: string, options?: Omit<RequestOptions, 'method'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'DELETE' });
  },

  upload<T>(endpoint: string, formData: FormData, options?: Omit<RequestOptions, 'method' | 'body'>) {
    return apiRequest<T>(endpoint, { ...options, method: 'POST', body: formData });
  },
};