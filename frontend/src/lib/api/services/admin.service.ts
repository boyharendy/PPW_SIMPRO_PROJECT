import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync } from '@/lib/storage-sync';
import type { ApiResponse } from '@/lib/types/api';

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

const DEFAULT_SETTINGS: AppSettingItem[] = [
  { key: 'survey_reminder_days', value: '7', deskripsi: 'Interval pengingat otomatis undangan survei mitra (hari)', tipe: 'NUMBER' },
  { key: 'survey_expiry_days', value: '30', deskripsi: 'Masa berlaku tautan token survei mitra (hari)', tipe: 'NUMBER' },
  { key: 'trip_report_deadline_days', value: '7', deskripsi: 'Batas hari penyampaian laporan perjalanan dinas setelah kepulangan', tipe: 'NUMBER' },
  { key: 'aduan_mode', value: 'LOGIN_PERMIT', deskripsi: 'Mode akses pengiriman aduan anonim (LOGIN_PERMIT | PUBLIK_CAPTCHA)', tipe: 'STRING' },
  { key: 'aduan_sla_days', value: '14', deskripsi: 'Target batas waktu penyelesaian aduan mahasiswa (hari kerja)', tipe: 'NUMBER' },
  { key: 'aduan_escalation_days', value: '3', deskripsi: 'Ambang eskalasi aduan yang belum diverifikasi (hari)', tipe: 'NUMBER' },
  { key: 'cpmk_threshold', value: '70', deskripsi: 'Ambang minimal ketercapaian CPMK perkuliahan (%)', tipe: 'NUMBER' },
  { key: 'max_upload_mb', value: '10', deskripsi: 'Batas maksimal ukuran berkas unggahan (MB)', tipe: 'NUMBER' },
];

const DEFAULT_USER_ROLES: UserRoleAssignmentItem[] = [
  {
    id: 'ur-seed-001',
    user_id: 'a0000000-0000-0000-0000-000000000002',
    nama_lengkap: 'Dr. Siti Nurhaliza, M.Kom.',
    email: 'gkm.si@univ.ac.id',
    role: 'PENGELOLA_ADUAN',
    penanganan_kekerasan: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'ur-seed-002',
    user_id: 'a0000000-0000-0000-0000-000000000003',
    nama_lengkap: 'Budi Santoso, S.Kom.',
    email: 'admin.si@univ.ac.id',
    role: 'PENGELOLA_ADUAN',
    penanganan_kekerasan: false,
    created_at: new Date().toISOString(),
  },
  {
    id: 'ur-seed-003',
    user_id: 'a0000000-0000-0000-0000-000000000004',
    nama_lengkap: 'Ir. Hendra Wijaya, M.Sc.',
    email: 'hendra.dosen@univ.ac.id',
    role: 'DOSEN_VERIFIKATOR',
    penanganan_kekerasan: false,
    created_at: new Date().toISOString(),
  },
  {
    id: 'ur-seed-004',
    user_id: 'a0000000-0000-0000-0000-000000000006',
    nama_lengkap: 'Dr. Rina Fitriani, M.Kom.',
    email: 'rina.dosen@univ.ac.id',
    role: 'DOSEN_VERIFIKATOR',
    penanganan_kekerasan: false,
    created_at: new Date().toISOString(),
  },
];

const SETTINGS_CACHE_KEY = 'simpro_admin_settings_v1';
const USER_ROLES_CACHE_KEY = 'simpro_admin_user_roles_v1';

export const adminService = {
  getSettings: async (): Promise<ApiResponse<AppSettingItem[]>> => {
    try {
      const res = await apiRequest<AppSettingItem[]>(API_ENDPOINTS.ADMIN.SETTINGS);
      if (Array.isArray(res.data) && res.data.length > 0) {
        storageSync.set(SETTINGS_CACHE_KEY, res.data);
        return res;
      }
    } catch {
      // Fallback ke cache lokal jika server tidak terjangkau
    }
    const cached = storageSync.get<AppSettingItem[]>(SETTINGS_CACHE_KEY, DEFAULT_SETTINGS);
    return { success: true, message: 'OK', data: cached };
  },

  updateSetting: async (key: string, value: string): Promise<ApiResponse<null>> => {
    const res = await apiRequest<null>(API_ENDPOINTS.ADMIN.SETTING_KEY(key), {
      method: 'PUT',
      body: { value: String(value) },
    });
    const current = storageSync.get<AppSettingItem[]>(SETTINGS_CACHE_KEY, DEFAULT_SETTINGS);
    const updated = current.some((item) => item.key === key)
      ? current.map((item) =>
          item.key === key ? { ...item, value: String(value), updated_at: new Date().toISOString() } : item
        )
      : [...current, { key, value: String(value), updated_at: new Date().toISOString() }];
    storageSync.set(SETTINGS_CACHE_KEY, updated);
    return res;
  },

  getUserRoles: async (): Promise<ApiResponse<UserRoleAssignmentItem[]>> => {
    try {
      const res = await apiRequest<UserRoleAssignmentItem[]>(API_ENDPOINTS.ADMIN.USER_ROLES);
      if (Array.isArray(res.data)) {
        storageSync.set(USER_ROLES_CACHE_KEY, res.data);
        return res;
      }
    } catch {
      // Fallback ke data penugasan lokal bila offline
    }
    const cached = storageSync.get<UserRoleAssignmentItem[]>(USER_ROLES_CACHE_KEY, DEFAULT_USER_ROLES);
    return { success: true, message: 'OK', data: cached };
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
