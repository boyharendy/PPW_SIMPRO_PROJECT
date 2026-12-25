import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockUkmDirectories,
  mockUkmMemberships,
  mockUkmParticipationStats,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type {
  UkmDirectory,
  UkmMembership,
  UkmParticipationStats,
} from '@/lib/types';

export const ukmService = {
  getDirectories: async (params?: { kategori?: string; status?: string }): Promise<ApiResponse<UkmDirectory[]>> => {
    try {
      const res = await apiRequest<UkmDirectory[]>(API_ENDPOINTS.UKM.DIRECTORIES, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.UKM_DIRECTORIES, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<UkmDirectory[]>(STORAGE_KEYS.UKM_DIRECTORIES, mockUkmDirectories);
    return { success: true, message: 'OK', data: local };
  },

  createDirectory: async (data: Partial<UkmDirectory>): Promise<ApiResponse<UkmDirectory>> => {
    const newDir: UkmDirectory = {
      id: data.id || `ukm-${Date.now()}`,
      kode_ukm: data.kode_ukm || `UKM-${Date.now()}`,
      nama_ukm: data.nama_ukm || '',
      kategori: data.kategori || 'PENALARAN',
      dosen_pembina_id: data.dosen_pembina_id || 'u-dosen1',
      dosen_pembina_nama: data.dosen_pembina_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      ketua_nim: data.ketua_nim || '',
      ketua_nama: data.ketua_nama || '',
      kontak_email: data.kontak_email || '',
      kontak_telepon: data.kontak_telepon || '',
      kontak_instagram: data.kontak_instagram,
      deskripsi: data.deskripsi || '',
      jadwal_rutin: data.jadwal_rutin || '',
      status_aktif: data.status_aktif || 'AKTIF',
      jumlah_anggota_aktif: 0,
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.UKM_DIRECTORIES, newDir, mockUkmDirectories);
    try {
      return await apiRequest<UkmDirectory>(API_ENDPOINTS.UKM.DIRECTORY_CREATE, {
        method: 'POST',
        body: newDir,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Direktori UKM disimpan secara lokal', data: newDir };
    }
  },

  updateDirectory: async (id: string, data: Partial<UkmDirectory>): Promise<ApiResponse<UkmDirectory>> => {
    const updated = storageSync.update(STORAGE_KEYS.UKM_DIRECTORIES, id, data, mockUkmDirectories);
    try {
      return await apiRequest<UkmDirectory>(API_ENDPOINTS.UKM.DIRECTORY_UPDATE(id), {
        method: 'PUT',
        body: data,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((d) => d.id === id) || updated[0];
      return { success: true, message: 'Direktori UKM diperbarui', data: found };
    }
  },

  getMemberships: async (params?: { ukm_id?: string; nim?: string; status?: string }): Promise<ApiResponse<UkmMembership[]>> => {
    try {
      const res = await apiRequest<UkmMembership[]>(API_ENDPOINTS.UKM.MEMBERSHIPS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.UKM_MEMBERSHIPS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<UkmMembership[]>(STORAGE_KEYS.UKM_MEMBERSHIPS, mockUkmMemberships);
    return { success: true, message: 'OK', data: local };
  },

  createMembership: async (data: Partial<UkmMembership>): Promise<ApiResponse<UkmMembership>> => {
    const newMem: UkmMembership = {
      id: data.id || `mem-${Date.now()}`,
      ukm_id: data.ukm_id || '',
      ukm_nama: data.ukm_nama || '',
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      jabatan: data.jabatan || 'ANGGOTA',
      periode_kepengurusan: data.periode_kepengurusan || '2024/2025',
      status: 'MENUNGGU',
      catatan: data.catatan,
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.UKM_MEMBERSHIPS, newMem, mockUkmMemberships);
    try {
      return await apiRequest<UkmMembership>(API_ENDPOINTS.UKM.MEMBERSHIP_CREATE, {
        method: 'POST',
        body: newMem,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Pendaftaran keanggotaan UKM dikirim', data: newMem };
    }
  },

  verifyMembership: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan?: string; diverifikasi_oleh?: string }
  ): Promise<ApiResponse<UkmMembership>> => {
    const previous = storageSync.get<UkmMembership[]>(STORAGE_KEYS.UKM_MEMBERSHIPS, mockUkmMemberships).find((m) => m.id === id);
    const updated = storageSync.update(
      STORAGE_KEYS.UKM_MEMBERSHIPS,
      id,
      {
        status: payload.status,
        catatan: payload.catatan,
        diverifikasi_oleh: payload.diverifikasi_oleh,
        diverifikasi_at: new Date().toISOString(),
      },
      mockUkmMemberships
    );

    // Sinkronkan jumlah anggota aktif di direktori lokal saat status berubah ke/dari TERVERIFIKASI
    const target = updated.find((m) => m.id === id);
    if (target && previous && previous.status !== payload.status) {
      const delta = payload.status === 'TERVERIFIKASI' ? 1 : previous.status === 'TERVERIFIKASI' ? -1 : 0;
      if (delta !== 0) {
        const dirs = storageSync.get<UkmDirectory[]>(STORAGE_KEYS.UKM_DIRECTORIES, mockUkmDirectories);
        storageSync.set(
          STORAGE_KEYS.UKM_DIRECTORIES,
          dirs.map((d) =>
            d.id === target.ukm_id
              ? { ...d, jumlah_anggota_aktif: Math.max(0, d.jumlah_anggota_aktif + delta) }
              : d
          )
        );
      }
    }

    try {
      return await apiRequest<UkmMembership>(API_ENDPOINTS.UKM.MEMBERSHIP_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = target || updated[0];
      return { success: true, message: 'Verifikasi keanggotaan UKM disimpan', data: found };
    }
  },

  getRecap: async (): Promise<ApiResponse<UkmParticipationStats[]>> => {
    try {
      const res = await apiRequest<UkmParticipationStats[]>(API_ENDPOINTS.UKM.RECAP);
      if (res.data && Array.isArray(res.data)) return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    return { success: true, message: 'OK', data: mockUkmParticipationStats };
  },
};
