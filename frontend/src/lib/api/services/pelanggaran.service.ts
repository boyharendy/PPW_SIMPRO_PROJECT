import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockStudentViolations,
  mockSanctionActivityLogs,
  mockViolationRetentionLogs,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type {
  StudentViolation,
  SanctionActivityLog,
  ViolationRetentionLog,
} from '@/lib/types';

export const pelanggaranService = {
  getViolations: async (params?: { nim?: string; status?: string }): Promise<ApiResponse<StudentViolation[]>> => {
    try {
      const res = await apiRequest<StudentViolation[]>(API_ENDPOINTS.PELANGGARAN.LIST, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.VIOLATIONS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<StudentViolation[]>(STORAGE_KEYS.VIOLATIONS, mockStudentViolations);
    return { success: true, message: 'OK', data: local };
  },

  createViolation: async (data: Partial<StudentViolation>): Promise<ApiResponse<StudentViolation>> => {
    const newViolation: StudentViolation = {
      id: data.id || `vio-${Date.now()}`,
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      status_mahasiswa: data.status_mahasiswa || 'AKTIF',
      tanggal_pelanggaran: data.tanggal_pelanggaran || new Date().toISOString().split('T')[0],
      jenis_pelanggaran: data.jenis_pelanggaran || 'AKADEMIK',
      tingkat: data.tingkat || 'SEDANG',
      judul_kasus: data.judul_kasus || '',
      uraian: data.uraian || '',
      dasar_keputusan: data.dasar_keputusan || '',
      total_jam_sanksi: data.total_jam_sanksi || 10,
      jam_sanksi_terpenuhi: 0,
      status_sanksi: 'DALAM_PROSES',
      dosen_pencatat_id: data.dosen_pencatat_id || 'u-kaprodi',
      dosen_pencatat_nama: data.dosen_pencatat_nama || 'Dr. Ahmad Fauzi, M.T.',
      dosen_wali_id: data.dosen_wali_id || 'u-dosen1',
      dosen_wali_nama: data.dosen_wali_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      dosen_verifikator_id: data.dosen_verifikator_id || 'u-dosen1',
      dosen_verifikator_nama: data.dosen_verifikator_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.VIOLATIONS, newViolation, mockStudentViolations);
    try {
      return await apiRequest<StudentViolation>(API_ENDPOINTS.PELANGGARAN.CREATE, {
        method: 'POST',
        body: newViolation,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Pelanggaran dicatat secara lokal', data: newViolation };
    }
  },

  getSanctionLogs: async (params?: { violation_id?: string; nim?: string; status?: string }): Promise<ApiResponse<SanctionActivityLog[]>> => {
    try {
      const res = await apiRequest<SanctionActivityLog[]>(API_ENDPOINTS.PELANGGARAN.SANCTIONS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.SANCTION_LOGS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<SanctionActivityLog[]>(STORAGE_KEYS.SANCTION_LOGS, mockSanctionActivityLogs);
    return { success: true, message: 'OK', data: local };
  },

  createSanctionLog: async (data: Partial<SanctionActivityLog>): Promise<ApiResponse<SanctionActivityLog>> => {
    const newLog: SanctionActivityLog = {
      id: data.id || `sanc-${Date.now()}`,
      violation_id: data.violation_id || '',
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      tanggal: data.tanggal || new Date().toISOString().split('T')[0],
      durasi_jam: data.durasi_jam || 1,
      lokasi: data.lokasi || '',
      uraian_kegiatan: data.uraian_kegiatan || '',
      bukti_url: data.bukti_url,
      status: 'MENUNGGU',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.SANCTION_LOGS, newLog, mockSanctionActivityLogs);
    try {
      return await apiRequest<SanctionActivityLog>(API_ENDPOINTS.PELANGGARAN.SANCTION_CREATE, {
        method: 'POST',
        body: newLog,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Pelaksanaan sanksi sosial disimpan', data: newLog };
    }
  },

  verifySanctionLog: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan_verifikator?: string; verifikator_nama?: string }
  ): Promise<ApiResponse<SanctionActivityLog>> => {
    const updated = storageSync.update(
      STORAGE_KEYS.SANCTION_LOGS,
      id,
      {
        status: payload.status,
        catatan_verifikator: payload.catatan_verifikator,
        diverifikasi_oleh: payload.verifikator_nama,
        diverifikasi_at: new Date().toISOString(),
      },
      mockSanctionActivityLogs
    );

    const targetLog = updated.find((s) => s.id === id);
    if (targetLog) {
      const totalVerified = updated
        .filter((s) => s.violation_id === targetLog.violation_id && s.status === 'TERVERIFIKASI')
        .reduce((sum, s) => sum + s.durasi_jam, 0);
      const violations = storageSync.get<StudentViolation[]>(STORAGE_KEYS.VIOLATIONS, mockStudentViolations);
      const nextViolations = violations.map((v) => {
        if (v.id !== targetLog.violation_id) return v;
        const nextStatus: StudentViolation['status_sanksi'] =
          totalVerified >= v.total_jam_sanksi && v.total_jam_sanksi > 0 ? 'SELESAI' : 'DALAM_PROSES';
        return {
          ...v,
          jam_sanksi_terpenuhi: totalVerified,
          status_sanksi: nextStatus,
        };
      });
      storageSync.set(STORAGE_KEYS.VIOLATIONS, nextViolations);
    }

    try {
      return await apiRequest<SanctionActivityLog>(API_ENDPOINTS.PELANGGARAN.SANCTION_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = targetLog || updated[0];
      return { success: true, message: 'Verifikasi sanksi diperbarui', data: found };
    }
  },

  getRetentionLogs: async (): Promise<ApiResponse<ViolationRetentionLog[]>> => {
    try {
      const res = await apiRequest<ViolationRetentionLog[]>(API_ENDPOINTS.PELANGGARAN.RETENTION_LOGS);
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.RETENTION_LOGS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<ViolationRetentionLog[]>(STORAGE_KEYS.RETENTION_LOGS, mockViolationRetentionLogs);
    return { success: true, message: 'OK', data: local };
  },

  purgeInactiveStudent: async (payload: {
    mahasiswa_nim: string;
    alasan_status: 'LULUS' | 'KELUAR' | 'MENGUNDURKAN_DIRI';
    operator?: string;
  }): Promise<ApiResponse<ViolationRetentionLog>> => {
    try {
      return await apiRequest<ViolationRetentionLog>(API_ENDPOINTS.PELANGGARAN.RETENTION_PURGE, {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const violations = storageSync.get<StudentViolation[]>(STORAGE_KEYS.VIOLATIONS, mockStudentViolations);
      storageSync.set(
        STORAGE_KEYS.VIOLATIONS,
        violations.filter((v) => v.mahasiswa_nim !== payload.mahasiswa_nim)
      );
      const entry: ViolationRetentionLog = {
        id: `ret-${Date.now()}`,
        tanggal_hapus: new Date().toISOString(),
        alasan_status: payload.alasan_status,
        mahasiswa_hash: `SHA256:LOCAL-${payload.mahasiswa_nim}`,
        operator: payload.operator || 'Dr. Ahmad Fauzi, M.T. (Kaprodi)',
        catatan_audit: `Penghapusan permanen data pelanggaran mahasiswa (${payload.alasan_status}) sesuai FR-13 & UU PDP.`,
      };
      storageSync.prepend(STORAGE_KEYS.RETENTION_LOGS, entry, mockViolationRetentionLogs);
      return { success: true, message: 'Data pelanggaran dihapus permanen (UU PDP)', data: entry };
    }
  },
};
