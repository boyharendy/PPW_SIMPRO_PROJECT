// ============================================================
// SIMPRO - Core API Client for Golang Backend
// ============================================================

import type { ApiResponse, ApiErrorResponse, AuthTokens } from '@/lib/types/api';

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
export const TOKEN_ROLE_KEY = 'simpro_token_role';
export const SIGNED_OUT_KEY = 'simpro_signed_out';
const LOGIN_SESSION_KEY = 'simpro_login_session';
/** Cookie tanpa masa berlaku: hilang saat peramban ditutup, tetapi terlihat dari semua tab. */
const BROWSER_OPEN_COOKIE = 'simpro_browser_open=1';
/** Dikirim ke window saat sesi login ditolak server dan pengguna harus masuk lagi. */
export const SESSION_ENDED_EVENT = 'simpro:session-ended';
/** Dikirim setelah penyimpanan ke server berhasil, supaya lonceng notifikasi ikut diperbarui. */
export const DATA_CHANGED_EVENT = 'simpro:data-changed';

const GET_CACHE_TTL_MS = 20_000;
const REF_CACHE_TTL_MS = 60_000;
const GET_CACHE_MAX_ENTRIES = 128;

interface CachedResponse {
  data: ApiResponse<unknown>;
  expiresAt: number;
}

const getResponseCache = new Map<string, CachedResponse>();
const inflightGetRequests = new Map<string, Promise<ApiResponse<unknown>>>();

function cloneResponse<T>(res: ApiResponse<T>): ApiResponse<T> {
  if (typeof structuredClone === 'function') {
    return structuredClone(res);
  }
  return JSON.parse(JSON.stringify(res)) as ApiResponse<T>;
}

/** Kosongkan cache respons GET di memori (dipanggil otomatis setelah mutasi atau ganti sesi/peran). */
export function invalidateApiCache(): void {
  getResponseCache.clear();
  inflightGetRequests.clear();
}

function isCacheableGet(method: string | undefined, endpoint: string, options: RequestOptions): boolean {
  const m = (method || 'GET').toUpperCase();
  if (m !== 'GET') return false;
  if (options.cache === 'no-store') return false;
  if (options.params && options.params.format) return false;
  if (
    endpoint.startsWith('/auth/') ||
    endpoint.startsWith('/public/') ||
    endpoint.startsWith('/attachments') ||
    endpoint === '/health'
  ) {
    return false;
  }
  return true;
}

function getCacheKey(endpoint: string, queryString: string): string {
  const role = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_ROLE_KEY) || '' : '';
  const tok = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) || '' : '';
  const tokTail = tok.length > 16 ? tok.slice(-16) : tok;
  return `${role}|${tokTail}|${endpoint}${queryString}`;
}

function getCacheTTL(endpoint: string): number {
  return endpoint.startsWith('/ref/') ? REF_CACHE_TTL_MS : GET_CACHE_TTL_MS;
}

function announceChange(method: string | undefined, endpoint: string) {
  if (!method || method.toUpperCase() === 'GET') return;
  invalidateApiCache();
  if (typeof window === 'undefined' || endpoint.startsWith('/auth/')) return;
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
}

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
  setTokenRole: (role: string): void => {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem(TOKEN_ROLE_KEY) !== role) {
      invalidateApiCache();
    }
    localStorage.setItem(TOKEN_ROLE_KEY, role);
  },
  /** Pengguna sudah menekan Keluar; halaman dasbor tertutup sampai ia masuk lagi. */
  isSignedOut: (): boolean => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(SIGNED_OUT_KEY) === '1';
  },
  setSignedOut: (signedOut: boolean): void => {
    if (typeof window === 'undefined') return;
    if (signedOut) localStorage.setItem(SIGNED_OUT_KEY, '1');
    else localStorage.removeItem(SIGNED_OUT_KEY);
  },
  /** Sesi berasal dari halaman login; token lama tanpa tanda ini tidak dipakai lagi. */
  isLoginSession: (): boolean => {
    if (typeof window === 'undefined') return false;
    const kind = localStorage.getItem(LOGIN_SESSION_KEY);
    return kind === '1' || (kind === 'sementara' && document.cookie.split('; ').includes(BROWSER_OPEN_COOKIE));
  },
  /** Tanpa `remember`, sesinya berakhir begitu peramban ditutup. */
  setLoginSession: (remember = true): void => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOGIN_SESSION_KEY, remember ? '1' : 'sementara');
    if (!remember) document.cookie = `${BROWSER_OPEN_COOKIE}; path=/; SameSite=Lax`;
  },
  clearTokens: (): void => {
    invalidateApiCache();
    if (typeof window === 'undefined') return;
    localStorage.removeItem(LOGIN_SESSION_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(TOKEN_ROLE_KEY);
  },
};

let inflightRefreshRequest: Promise<string | null> | null = null;

/** Tutup sesi yang ditolak server dan arahkan pengguna ke halaman login. */
function endLoginSession(): void {
  tokenStorage.setSignedOut(true);
  tokenStorage.clearTokens();
  window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
}

/** Token hampir habis masa berlakunya (kurang dari 30 detik). */
function isExpiring(token: string): boolean {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof exp === 'number' && exp * 1000 - Date.now() < 30_000;
  } catch {
    return false;
  }
}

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
        // Hanya penolakan yang mengakhiri sesi login; server sibuk atau mati bisa dicoba lagi.
        if (response.status === 400 || response.status === 401) endLoginSession();
        return null;
      }

      const json = (await response.json()) as ApiResponse<AuthTokens>;
      const newAccessToken = json?.data?.access_token;
      const newRefreshToken = json?.data?.refresh_token;

      if (!newAccessToken) {
        return null;
      }

      tokenStorage.setAccessToken(newAccessToken);
      if (newRefreshToken) {
        tokenStorage.setRefreshToken(newRefreshToken);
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

/** Token sesi login; diperpanjang lebih dulu bila hampir habis. */
export async function ensureSessionToken(): Promise<string | null> {
  const token = tokenStorage.getAccessToken();
  if (!token || !isExpiring(token)) return token;
  return (await refreshAccessToken()) || tokenStorage.getAccessToken();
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
  const requiresAuth = options.requiresAuth !== false && normalizedEndpoint !== '/auth/refresh';

  const queryString = buildQueryString(options.params);
  const cacheable = typeof window !== 'undefined' && isCacheableGet(options.method, normalizedEndpoint, options);
  const cacheKey = cacheable ? getCacheKey(normalizedEndpoint, queryString) : '';

  if (cacheable && !options._retried) {
    const cached = getResponseCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cloneResponse(cached.data as ApiResponse<T>);
    }
    const inflight = inflightGetRequests.get(cacheKey);
    if (inflight) {
      return cloneResponse((await inflight) as ApiResponse<T>);
    }
  }

  const runFetch = async (): Promise<ApiResponse<T>> => {
  const url = `${resolveApiBaseUrl()}${normalizedEndpoint}${queryString}`;

  const headers = new Headers(options.headers || {});

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  if (requiresAuth && !headers.has('Authorization')) {
    const token = await ensureSessionToken();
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

    // Token yang ditolak diperpanjang sekali; bila tetap ditolak, sesinya berakhir.
    if (response.status === 401 && requiresAuth) {
      // Token bisa sudah diganti oleh permintaan atau tab lain selagi permintaan ini berjalan.
      const stored = tokenStorage.getAccessToken();
      const replaced = stored && headers.get('Authorization') !== `Bearer ${stored}` ? stored : null;
      const freshToken = options._retried ? null : replaced || (await refreshAccessToken());
      if (freshToken) {
        const retryHeaders = new Headers(options.headers || {});
        retryHeaders.delete('Authorization');
        return apiRequest<T>(endpoint, { ...options, headers: retryHeaders, _retried: true });
      }
      if (options._retried || (tokenStorage.getAccessToken() && !tokenStorage.getRefreshToken())) endLoginSession();
    }

    if (response.ok) announceChange(options.method, normalizedEndpoint);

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

    const parsed = json as ApiResponse<T>;
    if (cacheable) {
      if (getResponseCache.size >= GET_CACHE_MAX_ENTRIES) {
        const now = Date.now();
        for (const [k, v] of getResponseCache.entries()) {
          if (now >= v.expiresAt) getResponseCache.delete(k);
        }
        if (getResponseCache.size >= GET_CACHE_MAX_ENTRIES) {
          getResponseCache.clear();
        }
      }
      getResponseCache.set(cacheKey, {
        data: cloneResponse(parsed),
        expiresAt: Date.now() + getCacheTTL(normalizedEndpoint),
      });
    }
    return parsed;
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
  };

  if (!cacheable || options._retried) {
    return runFetch();
  }
  const promise = runFetch().finally(() => {
    inflightGetRequests.delete(cacheKey);
  });
  inflightGetRequests.set(cacheKey, promise as Promise<ApiResponse<unknown>>);
  return cloneResponse(await promise);
}

/**
 * Hangatkan cache GET di latar belakang (mis. saat kursor diarahkan ke menu sidebar)
 * tanpa mengganggu sesi atau menampilkan galat bila dibatalkan/ditolak.
 */
export function prefetchGet(endpoint: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || !tokenStorage.getAccessToken()) return;
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const queryString = buildQueryString(params);
  const key = getCacheKey(normalizedEndpoint, queryString);
  const cached = getResponseCache.get(key);
  if (cached && Date.now() < cached.expiresAt) return;
  if (inflightGetRequests.has(key)) return;
  void apiRequest(normalizedEndpoint, { method: 'GET', params }).catch(() => undefined);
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