import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockScholarshipRecipients, mockScholarshipWorkLogs } from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type { ScholarshipRecipient, ScholarshipWorkLog } from '@/lib/types';

export interface BeasiswaRecapData {
  total_penerima: number;
  aktif: number;
  selesai: number;
  berisiko: number;
  total_jam_terverifikasi: number;
  log_menunggu: number;
}

export const beasiswaService = {
  getRecipients: async (params?: { status?: string }): Promise<ApiResponse<ScholarshipRecipient[]>> => {
    try {
      const res = await apiRequest<ScholarshipRecipient[]>(API_ENDPOINTS.BEASISWA.RECIPIENTS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.BEASISWA_RECIPIENTS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<ScholarshipRecipient[]>(STORAGE_KEYS.BEASISWA_RECIPIENTS, mockScholarshipRecipients);
    return { success: true, message: 'OK', data: local };
  },

  createRecipient: async (data: Partial<ScholarshipRecipient>): Promise<ApiResponse<ScholarshipRecipient>> => {
    const newRec: ScholarshipRecipient = {
      id: data.id || `bea-${Date.now()}`,
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      program_studi: data.program_studi || 'Sistem Informasi',
      jenis_beasiswa: data.jenis_beasiswa || 'KIP Kuliah',
      pemberi_beasiswa: data.pemberi_beasiswa || 'Kemendikbudristek',
      periode: data.periode || '2024/2025 Ganjil',
      kewajiban_jam: data.kewajiban_jam || 50,
      jam_terverifikasi: 0,
      jam_menunggu: 0,
      status: 'AKTIF',
      dosen_verifikator_id: data.dosen_verifikator_id || 'u-dosen1',
      dosen_verifikator_nama: data.dosen_verifikator_nama || 'Dr. Eng. Hendra Wijaya, M.Sc.',
      is_berisiko: false,
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.BEASISWA_RECIPIENTS, newRec, mockScholarshipRecipients);
    try {
      return await apiRequest<ScholarshipRecipient>(API_ENDPOINTS.BEASISWA.RECIPIENT_CREATE, {
        method: 'POST',
        body: newRec,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Penerima beasiswa disimpan secara lokal', data: newRec };
    }
  },

  getWorkLogs: async (params?: { penerima_id?: string; mahasiswa_nim?: string; status?: string }): Promise<ApiResponse<ScholarshipWorkLog[]>> => {
    try {
      const res = await apiRequest<ScholarshipWorkLog[]>(API_ENDPOINTS.BEASISWA.LOGS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.BEASISWA_LOGS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<ScholarshipWorkLog[]>(STORAGE_KEYS.BEASISWA_LOGS, mockScholarshipWorkLogs);
    return { success: true, message: 'OK', data: local };
  },

  createWorkLog: async (data: Partial<ScholarshipWorkLog>): Promise<ApiResponse<ScholarshipWorkLog>> => {
    const newLog: ScholarshipWorkLog = {
      id: data.id || `jk-${Date.now()}`,
      penerima_id: data.penerima_id || data.recipient_id || '',
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      tanggal_kegiatan: data.tanggal_kegiatan || data.tanggal || new Date().toISOString().split('T')[0],
      kategori: data.kategori || data.kategori_kegiatan || 'LAINNYA',
      deskripsi_kegiatan: data.deskripsi_kegiatan || data.uraian_kegiatan || '',
      jumlah_jam: data.jumlah_jam || data.durasi_jam || 1,
      bukti_nama_berkas: data.bukti_nama_berkas || data.bukti_url,
      status: 'MENUNGGU',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.BEASISWA_LOGS, newLog, mockScholarshipWorkLogs);
    try {
      return await apiRequest<ScholarshipWorkLog>(API_ENDPOINTS.BEASISWA.LOG_CREATE, {
        method: 'POST',
        body: newLog,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Log jam karya dicatat secara lokal', data: newLog };
    }
  },

  verifyWorkLog: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan_verifikator?: string; verifikator_nama?: string }
  ): Promise<ApiResponse<ScholarshipWorkLog>> => {
    const updated = storageSync.update(
      STORAGE_KEYS.BEASISWA_LOGS,
      id,
      {
        status: payload.status,
        catatan_verifikator: payload.catatan_verifikator,
        dosen_verifikator_nama: payload.verifikator_nama,
        diverifikasi_at: new Date().toISOString(),
      },
      mockScholarshipWorkLogs
    );
    try {
      return await apiRequest<ScholarshipWorkLog>(API_ENDPOINTS.BEASISWA.LOG_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((l) => l.id === id) || updated[0];
      return { success: true, message: 'Verifikasi jam karya disimpan', data: found };
    }
  },

  getRecap: async (): Promise<ApiResponse<BeasiswaRecapData>> => {
    try {
      const res = await apiRequest<BeasiswaRecapData>(API_ENDPOINTS.BEASISWA.RECAP);
      if (res.data) return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const recs = storageSync.get<ScholarshipRecipient[]>(STORAGE_KEYS.BEASISWA_RECIPIENTS, mockScholarshipRecipients);
    const logs = storageSync.get<ScholarshipWorkLog[]>(STORAGE_KEYS.BEASISWA_LOGS, mockScholarshipWorkLogs);
    return {
      success: true,
      message: 'OK',
      data: {
        total_penerima: recs.length,
        aktif: recs.filter((r) => r.status === 'AKTIF').length,
        selesai: recs.filter((r) => r.status === 'SELESAI').length,
        berisiko: recs.filter((r) => r.is_berisiko).length,
        total_jam_terverifikasi: recs.reduce((acc, r) => acc + r.jam_terverifikasi, 0),
        log_menunggu: logs.filter((l) => l.status === 'MENUNGGU').length,
      },
    };
  },
};
