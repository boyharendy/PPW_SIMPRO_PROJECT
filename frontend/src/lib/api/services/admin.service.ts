import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { readList } from './service-helpers';
import type { ApiResponse } from '@/lib/types/api';
import { parseQualitySettings, type QualitySettings } from '@/lib/quality-settings';

export interface AppSettingItem {
  key: string;
  value: string;
  deskripsi?: string;
  tipe?: 'STRING' | 'NUMBER' | 'BOOLEAN' | 'JSON';
  is_secret?: boolean;
  updated_at?: string;
}

export interface UserRoleAssignmentItem {
  id: string;
  user_id: string;
  nama_lengkap?: string;
  email?: string;
  role: string;
  penanganan_kekerasan: boolean;
  created_at: string;
}

export interface AccountRolesItem {
  id: string;
  nama_lengkap: string;
  email: string;
  /** MAHASISWA, DOSEN, atau TENDIK; kosong bila jenis akun tidak diketahui. */
  tipe_pengguna?: string;
  roles: string[];
  penanganan_kekerasan: boolean;
  is_active: boolean;
}

export interface AuditLogItem {
  id: string;
  user_id?: string;
  nama_user?: string;
  aksi: string;
  tabel: string;
  record_id: string;
  data_lama?: Record<string, unknown>;
  data_baru?: Record<string, unknown>;
  created_at: string;
}

export const adminService = {
  getSettings: async (): Promise<ApiResponse<AppSettingItem[]>> => {
    return readList(() => apiRequest<AppSettingItem[]>(API_ENDPOINTS.ADMIN.SETTINGS));
  },

  /** Tenggat dan target yang berlaku untuk mengisi awal formulir; nilai bawaan bila gagal dimuat. */
  getQualitySettings: async (): Promise<QualitySettings> => {
    const res = await adminService.getSettings().catch(() => null);
    return parseQualitySettings(res?.data);
  },

  updateSetting: async (key: string, value: string): Promise<ApiResponse<null>> => {
    return apiRequest<null>(API_ENDPOINTS.ADMIN.SETTING_KEY(key), {
      method: 'PUT',
      body: { value: String(value) },
    });
  },

  getUserRoles: async (): Promise<ApiResponse<UserRoleAssignmentItem[]>> => {
    return readList(() => apiRequest<UserRoleAssignmentItem[]>(API_ENDPOINTS.ADMIN.USER_ROLES));
  },

  assignUserRole: async (payload: {
    user_id: string;
    nama_lengkap?: string;
    email?: string;
    role: string;
    penanganan_kekerasan?: boolean;
  }): Promise<ApiResponse<UserRoleAssignmentItem>> => {
    const res = await apiRequest<UserRoleAssignmentItem>(API_ENDPOINTS.ADMIN.USER_ROLES, {
      method: 'POST',
      body: {
        user_id: payload.user_id,
        nama_lengkap: payload.nama_lengkap,
        email: payload.email,
        role: payload.role,
        penanganan_kekerasan: Boolean(payload.penanganan_kekerasan),
      },
    });
    return res;
  },

  revokeUserRole: async (id: string): Promise<ApiResponse<null>> => {
    return apiRequest<null>(API_ENDPOINTS.ADMIN.USER_ROLE_ID(id), {
      method: 'DELETE',
    });
  },

  listAccounts: async (search = ''): Promise<ApiResponse<AccountRolesItem[]>> => {
    return apiRequest<AccountRolesItem[]>(API_ENDPOINTS.ADMIN.ACCOUNTS, {
      params: search ? { search } : undefined,
    });
  },

  setAccountRoles: async (
    userId: string,
    payload: { roles: string[]; penanganan_kekerasan: boolean }
  ): Promise<ApiResponse<AccountRolesItem>> => {
    return apiRequest<AccountRolesItem>(API_ENDPOINTS.ADMIN.ACCOUNT_ROLES(userId), {
      method: 'PUT',
      body: payload,
    });
  },

  /** Memindahkan jabatan Kaprodi ke akun dosen lain (Admin Prodi). */
  replaceKaprodi: async (userId: string): Promise<ApiResponse<AccountRolesItem>> => {
    return apiRequest<AccountRolesItem>(API_ENDPOINTS.ADMIN.KAPRODI, {
      method: 'PUT',
      body: { user_id: userId },
    });
  },

  getAuditLogs: async (page = 1, limit = 15): Promise<ApiResponse<AuditLogItem[]>> => {
    try {
      const res = await apiRequest<AuditLogItem[]>(API_ENDPOINTS.ADMIN.AUDIT_LOGS, {
        params: { page, limit },
      });
      if (Array.isArray(res.data)) {
        return res;
      }
    } catch {
      // Fallback kosong
    }
    return { success: true, message: 'OK', data: [] };
  },

  runScheduler: async (): Promise<ApiResponse<Record<string, unknown>>> => {
    return apiRequest<Record<string, unknown>>(API_ENDPOINTS.ADMIN.RUN_SCHEDULER, {
      method: 'POST',
    });
  },
};

export default adminService;
