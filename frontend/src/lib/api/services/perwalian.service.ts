import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockClassPerwalianReports, mockDosenWaliSessions } from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type { ClassPerwalianReport, DosenWaliSessionReport } from '@/lib/types';

export interface PerwalianRecapData {
  total_laporan_kelas: number;
  terverifikasi: number;
  menunggu_verifikasi: number;
  belum_mengisi: number;
  total_sesi_bimbingan: number;
  sesi_selesai: number;
  isu_berulang: string[];
}

export const perwalianService = {
  getClassReports: async (params?: { kelas?: string; status?: string }): Promise<ApiResponse<ClassPerwalianReport[]>> => {
    try {
      const res = await apiRequest<ClassPerwalianReport[]>(API_ENDPOINTS.PERWALIAN.CLASS_LIST, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.PERWALIAN_REPORTS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<ClassPerwalianReport[]>(STORAGE_KEYS.PERWALIAN_REPORTS, mockClassPerwalianReports);
    return { success: true, message: 'OK', data: local };
  },

  createClassReport: async (data: Partial<ClassPerwalianReport>): Promise<ApiResponse<ClassPerwalianReport>> => {
    const newReport: ClassPerwalianReport = {
      id: data.id || `pw-${Date.now()}`,
      kelas: data.kelas || 'SI-2024-A',
      angkatan: data.angkatan || 2024,
      semester: data.semester || 'GANJIL',
      tahun_akademik: data.tahun_akademik || '2024/2025',
      ketua_kelas_nim: data.ketua_kelas_nim || '',
      ketua_kelas_nama: data.ketua_kelas_nama || '',
      dosen_wali_id: data.dosen_wali_id || 'u-dosen1',
      dosen_wali_nama: data.dosen_wali_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      kondisi_umum: data.kondisi_umum || '',
      kendala_akademik: data.kendala_akademik || '',
      kendala_non_akademik: data.kendala_non_akademik || '',
      aspirasi_mahasiswa: data.aspirasi_mahasiswa || '',
      mahasiswa_perhatian: data.mahasiswa_perhatian || [],
      status: data.status || 'TERKIRIM',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.PERWALIAN_REPORTS, newReport, mockClassPerwalianReports);
    try {
      return await apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_CREATE, {
        method: 'POST',
        body: newReport,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Laporan perwalian disimpan secara lokal', data: newReport };
    }
  },

  verifyClassReport: async (id: string, catatan: string): Promise<ApiResponse<ClassPerwalianReport>> => {
    const patch: Partial<ClassPerwalianReport> = {
      status: 'TERVERIFIKASI',
      catatan_verifikasi_dosen: catatan,
      diverifikasi_at: new Date().toISOString(),
    };
    const updated = storageSync.update(STORAGE_KEYS.PERWALIAN_REPORTS, id, patch, mockClassPerwalianReports);
    try {
      return await apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_VERIFY(id), {
        method: 'PATCH',
        body: { catatan },
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((r) => r.id === id) || updated[0];
      return { success: true, message: 'Laporan diverifikasi secara lokal', data: found };
    }
  },

  getAdvisorSessions: async (params?: { kelas?: string; status?: string }): Promise<ApiResponse<DosenWaliSessionReport[]>> => {
    try {
      const res = await apiRequest<DosenWaliSessionReport[]>(API_ENDPOINTS.PERWALIAN.SESSION_LIST, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.PERWALIAN_SESSIONS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<DosenWaliSessionReport[]>(STORAGE_KEYS.PERWALIAN_SESSIONS, mockDosenWaliSessions);
    return { success: true, message: 'OK', data: local };
  },

  createAdvisorSession: async (data: Partial<DosenWaliSessionReport>): Promise<ApiResponse<DosenWaliSessionReport>> => {
    const newSession: DosenWaliSessionReport = {
      id: data.id || `ses-${Date.now()}`,
      dosen_wali_id: data.dosen_wali_id || 'u-dosen1',
      dosen_wali_nama: data.dosen_wali_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      kelas: data.kelas || 'SI-2024-A',
      angkatan: data.angkatan || 2024,
      semester: data.semester || 'GANJIL',
      tahun_akademik: data.tahun_akademik || '2024/2025',
      sesi: data.sesi || 'TENGAH_SEMESTER',
      tanggal_sesi: data.tanggal_sesi || new Date().toISOString().split('T')[0],
      total_mahasiswa: data.total_mahasiswa || 0,
      hadir_mahasiswa: data.hadir_mahasiswa || 0,
      topik_bahasan: data.topik_bahasan || '',
      catatan_per_mahasiswa: data.catatan_per_mahasiswa || [],
      rekomendasi: data.rekomendasi || '',
      rencana_tindak_lanjut: data.rencana_tindak_lanjut || '',
      status: data.status || 'SELESAI',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.PERWALIAN_SESSIONS, newSession, mockDosenWaliSessions);
    try {
      return await apiRequest<DosenWaliSessionReport>(API_ENDPOINTS.PERWALIAN.SESSION_CREATE, {
        method: 'POST',
        body: newSession,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Notulen sesi perwalian disimpan secara lokal', data: newSession };
    }
  },

  getRecap: async (): Promise<ApiResponse<PerwalianRecapData>> => {
    try {
      const res = await apiRequest<PerwalianRecapData>(API_ENDPOINTS.PERWALIAN.RECAP);
      if (res.data) return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const reports = storageSync.get<ClassPerwalianReport[]>(STORAGE_KEYS.PERWALIAN_REPORTS, mockClassPerwalianReports);
    const sessions = storageSync.get<DosenWaliSessionReport[]>(STORAGE_KEYS.PERWALIAN_SESSIONS, mockDosenWaliSessions);
    return {
      success: true,
      message: 'OK',
      data: {
        total_laporan_kelas: reports.length,
        terverifikasi: reports.filter((r) => r.status === 'TERVERIFIKASI').length,
        menunggu_verifikasi: reports.filter((r) => r.status === 'TERKIRIM').length,
        belum_mengisi: reports.filter((r) => r.status === 'BELUM' || r.status === 'DRAF').length,
        total_sesi_bimbingan: sessions.length,
        sesi_selesai: sessions.filter((s) => s.status === 'SELESAI').length,
        isu_berulang: [],
      },
    };
  },
};
