// ============================================================
// SIMPRO - Auth Service for Golang Backend
// ============================================================

import { apiClient, tokenStorage } from '@/lib/api/client';
import { API_ENDPOINTS } from '@/lib/api/endpoints';
import type {
  ApiResponse,
  AuthResponse,
  AuthTokens,
  CodeSent,
  LoginPayload,
  RegisterPayload,
  UserSession,
} from '@/lib/types/api';
import type { Role } from '@/lib/types';

export const authService = {
  /**
   * Login user with username and password
   */
  async login(payload: LoginPayload, options?: Pick<RequestInit, 'redirect'>): Promise<ApiResponse<AuthResponse>> {
    const res = await apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.LOGIN, payload, {
      ...options,
      requiresAuth: false,
    });

    if (res.data?.tokens?.access_token) {
      tokenStorage.setAccessToken(res.data.tokens.access_token);
      if (res.data.tokens.refresh_token) {
        tokenStorage.setRefreshToken(res.data.tokens.refresh_token);
      }
    }

    return res;
  },

  /**
   * Register a new user
   */
  async register(payload: RegisterPayload): Promise<ApiResponse<AuthResponse>> {
    const res = await apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.REGISTER, payload, {
      requiresAuth: false,
    });

    if (res.data?.tokens?.access_token) {
      tokenStorage.setAccessToken(res.data.tokens.access_token);
      if (res.data.tokens.refresh_token) {
        tokenStorage.setRefreshToken(res.data.tokens.refresh_token);
      }
    }

    return res;
  },

  /**
   * Fetch current authenticated user session
   */
  async getMe(): Promise<ApiResponse<UserSession>> {
    return apiClient.get<UserSession>(API_ENDPOINTS.AUTH.ME);
  },

  /**
   * Switch user active role and store the newly minted JWT
   */
  async switchRole(role: Role): Promise<ApiResponse<AuthResponse>> {
    const res = await apiClient.post<AuthResponse>(API_ENDPOINTS.AUTH.SWITCH_ROLE, { role });

    if (res.data?.tokens?.access_token) {
      tokenStorage.setAccessToken(res.data.tokens.access_token);
      if (res.data.tokens.refresh_token) {
        tokenStorage.setRefreshToken(res.data.tokens.refresh_token);
      }
    }

    return res;
  },

  /** Ganti kata sandi akun sendiri. Tanpa kode, server mengirim kode ke Gmail yang dikaitkan (bila ada). */
  async changePassword(payload: { password_lama: string; password_baru: string; kode?: string }): Promise<ApiResponse<CodeSent | null>> {
    return apiClient.post<CodeSent | null>(API_ENDPOINTS.AUTH.CHANGE_PASSWORD, payload, { timeout: 60_000 });
  },

  /** Kaitkan Gmail ke akun sendiri. Tanpa kode, server mengirim kode ke alamat itu. */
  async linkGmail(payload: { gmail: string; password_lama: string; kode?: string }): Promise<ApiResponse<CodeSent | null>> {
    return apiClient.post<CodeSent | null>(API_ENDPOINTS.AUTH.GMAIL, payload, { timeout: 60_000 });
  },

  /**
   * Refresh access token
   */
  async refreshToken(): Promise<ApiResponse<AuthTokens>> {
    const refreshToken = tokenStorage.getRefreshToken();
    const res = await apiClient.post<AuthTokens>(API_ENDPOINTS.AUTH.REFRESH, {
      refresh_token: refreshToken,
    }, { requiresAuth: false });

    if (res.data?.access_token) {
      tokenStorage.setAccessToken(res.data.access_token);
      if (res.data.refresh_token) tokenStorage.setRefreshToken(res.data.refresh_token);
    }

    return res;
  },

  /**
   * Logout user and clear tokens
   */
  async logout(): Promise<void> {
    try {
      await apiClient.post(API_ENDPOINTS.AUTH.LOGOUT, undefined, { timeout: 5000 });
    } catch {
      // Ignore network error on logout
    } finally {
      tokenStorage.clearTokens();
    }
  },
};
