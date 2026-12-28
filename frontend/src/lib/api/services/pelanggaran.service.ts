import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse, toWholeHours } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockStudentViolations,
  mockSanctionActivityLogs,
  mockViolationRetentionLogs,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import { fetchDosenOptions, type DosenOption } from './dosen-options';
import type {
  StudentViolation,
  SanctionActivityLog,
  ViolationRetentionLog,
} from '@/lib/types';

// Modul 3 - Pelanggaran & Jam Sanksi Sosial.
// Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
// error backend diteruskan ke pemanggil apa adanya.

const localViolations = () => storageSync.get<StudentViolation[]>(STORAGE_KEYS.VIOLATIONS, mockStudentViolations);
const localSanctions = () =>
  storageSync.get<SanctionActivityLog[]>(STORAGE_KEYS.SANCTION_LOGS, mockSanctionActivityLogs);

async function listFromApi<T>(endpoint: string, params?: Record<string, unknown>): Promise<ApiResponse<T[]>> {
  const res = await apiRequest<T[]>(endpoint, { params });
  return { ...res, data: Array.isArray(res.data) ? res.data : [] };
}

export const pelanggaranService = {
  /** Akun aktif berperan Dosen Verifikator atau Dosen Wali. */
  getDosenOptions: (peran: 'DOSEN_VERIFIKATOR' | 'DOSEN_WALI'): Promise<ApiResponse<DosenOption[]>> =>
    fetchDosenOptions(API_ENDPOINTS.PELANGGARAN.DOSEN_OPTIONS, { peran }),

  /** Kaprodi mengganti Dosen Verifikator dan Dosen Wali kasus (dosen_wali_id kosong = tanpa Dosen Wali). */
  updateAssignment: async (
    id: string,
    data: { dosen_verifikator_id: string; dosen_verifikator_nama: string; dosen_wali_id: string; dosen_wali_nama: string },
  ): Promise<ApiResponse<StudentViolation>> => {
    if (!data.dosen_verifikator_id.trim()) throw new Error('Dosen verifikator wajib dipilih.');
    if (!isDemoMode()) {
      return apiRequest<StudentViolation>(API_ENDPOINTS.PELANGGARAN.ASSIGNMENT(id), { method: 'PATCH', body: data });
    }
    const list = storageSync.update(
      STORAGE_KEYS.VIOLATIONS,
      id,
      {
        dosen_verifikator_id: data.dosen_verifikator_id,
        dosen_verifikator_nama: data.dosen_verifikator_nama,
        dosen_wali_id: data.dosen_wali_id,
        dosen_wali_nama: data.dosen_wali_id ? data.dosen_wali_nama : '',
      },
      mockStudentViolations,
    );
    const found = list.find((v) => v.id === id);
    if (!found) throw new Error('Data pelanggaran tidak ditemukan.');
    return localResponse(found, 'Mode demo: penugasan dosen diperbarui lokal');
  },

  getViolations: async (params?: { nim?: string; status?: string }): Promise<ApiResponse<StudentViolation[]>> => {
    if (!isDemoMode()) return listFromApi<StudentViolation>(API_ENDPOINTS.PELANGGARAN.LIST, params);
    return localResponse(
      localViolations().filter(
        (v) => (!params?.nim || v.mahasiswa_nim === params.nim) && (!params?.status || v.status_sanksi === params.status)
      )
    );
  },

  createViolation: async (data: Partial<StudentViolation>): Promise<ApiResponse<StudentViolation>> => {
    const totalJam = toWholeHours(data.total_jam_sanksi ?? 10);
    if (!isDemoMode()) {
      // id & dosen pencatat ditentukan server; jangan kirim id buatan klien.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _ignored, ...body } = data;
      return apiRequest<StudentViolation>(API_ENDPOINTS.PELANGGARAN.CREATE, {
        method: 'POST',
        body: { ...body, total_jam_sanksi: totalJam, jam_sanksi_terpenuhi: 0, status_sanksi: 'DALAM_PROSES' },
      });
    }
    const newViolation: StudentViolation = {
      id: `vio-${Date.now()}`,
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
      total_jam_sanksi: totalJam,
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
    return localResponse(newViolation, 'Mode demo: pelanggaran dicatat lokal');
  },

  getSanctionLogs: async (params?: {
    violation_id?: string;
    nim?: string;
    status?: string;
  }): Promise<ApiResponse<SanctionActivityLog[]>> => {
    if (!isDemoMode()) return listFromApi<SanctionActivityLog>(API_ENDPOINTS.PELANGGARAN.SANCTIONS, params);
    return localResponse(
      localSanctions().filter(
        (s) =>
          (!params?.violation_id || s.violation_id === params.violation_id) &&
          (!params?.nim || s.mahasiswa_nim === params.nim) &&
          (!params?.status || s.status === params.status)
      )
    );
  },

  createSanctionLog: async (data: Partial<SanctionActivityLog>): Promise<ApiResponse<SanctionActivityLog>> => {
    const durasi = toWholeHours(data.durasi_jam ?? 1);
    if (!isDemoMode()) {
      // NIM & nama mahasiswa disalin server dari data pelanggaran.
      return apiRequest<SanctionActivityLog>(API_ENDPOINTS.PELANGGARAN.SANCTION_CREATE, {
        method: 'POST',
        body: {
          violation_id: data.violation_id,
          tanggal: data.tanggal || new Date().toISOString().split('T')[0],
          durasi_jam: durasi,
          lokasi: data.lokasi || '',
          uraian_kegiatan: data.uraian_kegiatan || '',
          bukti_url: data.bukti_url,
        },
      });
    }
    const violation = localViolations().find((v) => v.id === data.violation_id);
    if (!violation) throw new Error('Data pelanggaran tidak ditemukan.');
    if (violation.status_sanksi === 'SELESAI') throw new Error('Sanksi untuk pelanggaran ini sudah selesai.');
    const newLog: SanctionActivityLog = {
      id: `sanc-${Date.now()}`,
      violation_id: violation.id,
      mahasiswa_nim: violation.mahasiswa_nim,
      mahasiswa_nama: violation.mahasiswa_nama,
      tanggal: data.tanggal || new Date().toISOString().split('T')[0],
      durasi_jam: durasi,
      lokasi: data.lokasi || '',
      uraian_kegiatan: data.uraian_kegiatan || '',
      bukti_url: data.bukti_url,
      status: 'MENUNGGU',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.SANCTION_LOGS, newLog, mockSanctionActivityLogs);
    return localResponse(newLog, 'Mode demo: pelaksanaan sanksi disimpan lokal');
  },

  verifySanctionLog: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan_verifikator?: string; verifikator_nama?: string }
  ): Promise<ApiResponse<SanctionActivityLog>> => {
    if (!isDemoMode()) {
      return apiRequest<SanctionActivityLog>(API_ENDPOINTS.PELANGGARAN.SANCTION_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    }
    const current = localSanctions().find((s) => s.id === id);
    if (!current) throw new Error('Log sanksi tidak ditemukan.');
    if (current.status !== 'MENUNGGU') throw new Error('Hanya log berstatus MENUNGGU yang dapat diverifikasi.');

    const updated = storageSync.update<SanctionActivityLog>(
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

    const targetLog = updated.find((s) => s.id === id) as SanctionActivityLog;
    const totalVerified = updated
      .filter((s) => s.violation_id === targetLog.violation_id && s.status === 'TERVERIFIKASI')
      .reduce((sum, s) => sum + s.durasi_jam, 0);
    const nextViolations = localViolations().map((v) => {
      if (v.id !== targetLog.violation_id) return v;
      const nextStatus: StudentViolation['status_sanksi'] =
        totalVerified >= v.total_jam_sanksi && v.total_jam_sanksi > 0 ? 'SELESAI' : 'DALAM_PROSES';
      return { ...v, jam_sanksi_terpenuhi: totalVerified, status_sanksi: nextStatus };
    });
    storageSync.set(STORAGE_KEYS.VIOLATIONS, nextViolations);
    return localResponse(targetLog, 'Mode demo: verifikasi sanksi disimpan lokal');
  },

  getRetentionLogs: async (): Promise<ApiResponse<ViolationRetentionLog[]>> => {
    if (!isDemoMode()) return listFromApi<ViolationRetentionLog>(API_ENDPOINTS.PELANGGARAN.RETENTION_LOGS);
    return localResponse(
      storageSync.get<ViolationRetentionLog[]>(STORAGE_KEYS.RETENTION_LOGS, mockViolationRetentionLogs)
    );
  },

  purgeInactiveStudent: async (payload: {
    mahasiswa_nim: string;
    alasan_status: 'LULUS' | 'KELUAR' | 'MENGUNDURKAN_DIRI';
    operator?: string;
  }): Promise<ApiResponse<ViolationRetentionLog>> => {
    if (!isDemoMode()) {
      return apiRequest<ViolationRetentionLog>(API_ENDPOINTS.PELANGGARAN.RETENTION_PURGE, {
        method: 'POST',
        body: payload,
      });
    }
    storageSync.set(
      STORAGE_KEYS.VIOLATIONS,
      localViolations().filter((v) => v.mahasiswa_nim !== payload.mahasiswa_nim)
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
    return localResponse(entry, 'Mode demo: data pelanggaran dihapus (lokal)');
  },
};
