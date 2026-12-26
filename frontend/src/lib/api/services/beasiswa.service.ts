import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse, toWholeHours } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockScholarshipRecipients, mockScholarshipWorkLogs } from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type { ScholarshipRecipient, ScholarshipStatus, ScholarshipWorkLog, WorkLogCategory } from '@/lib/types';

// Modul 2 - Beasiswa & Jam Karya.
// Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
// error backend diteruskan ke pemanggil apa adanya.

export interface BeasiswaRecapData {
  total_penerima: number;
  aktif: number;
  selesai: number;
  berisiko: number;
  total_jam_terverifikasi: number;
  log_menunggu: number;
}

export interface RecipientInput {
  mahasiswa_nim: string;
  mahasiswa_nama: string;
  angkatan: number;
  program_studi?: string;
  jenis_beasiswa: string;
  pemberi_beasiswa: string;
  periode: string;
  kewajiban_jam: number;
  dosen_verifikator_nama: string;
  dosen_verifikator_id?: string;
}

export interface WorkLogInput {
  tanggal_kegiatan: string;
  kategori: WorkLogCategory;
  deskripsi_kegiatan: string;
  jumlah_jam: number;
  bukti_nama_berkas?: string;
  /** Berkas bukti (data URL) agar Dosen Verifikator dapat membukanya. */
  bukti_url?: string;
}

export interface VerifyWorkLogInput {
  status: 'TERVERIFIKASI' | 'DITOLAK';
  catatan_verifikator?: string;
  verifikator_nama?: string;
}

const localRecipients = () =>
  storageSync.get<ScholarshipRecipient[]>(STORAGE_KEYS.BEASISWA_RECIPIENTS, mockScholarshipRecipients);
const localLogs = () => storageSync.get<ScholarshipWorkLog[]>(STORAGE_KEYS.BEASISWA_LOGS, mockScholarshipWorkLogs);

const logHours = (log: ScholarshipWorkLog) => Number(log.jumlah_jam ?? log.durasi_jam ?? 0);

/** Mode demo: hitung ulang jam penerima dari log lokal (meniru trigger DB). */
function recalcLocalRecipient(penerimaId: string | undefined) {
  if (!penerimaId) return;
  const logs = localLogs().filter((l) => (l.penerima_id || l.recipient_id) === penerimaId);
  const verified = logs.filter((l) => l.status === 'TERVERIFIKASI').reduce((acc, l) => acc + logHours(l), 0);
  const pending = logs.filter((l) => l.status === 'MENUNGGU').reduce((acc, l) => acc + logHours(l), 0);
  storageSync.update<ScholarshipRecipient>(
    STORAGE_KEYS.BEASISWA_RECIPIENTS,
    penerimaId,
    { jam_terverifikasi: verified, jam_menunggu: pending },
    mockScholarshipRecipients
  );
}

export const beasiswaService = {
  getRecipients: async (params?: { status?: string }): Promise<ApiResponse<ScholarshipRecipient[]>> => {
    if (isDemoMode()) {
      return localResponse(localRecipients().filter((r) => !params?.status || r.status === params.status));
    }
    const res = await apiRequest<ScholarshipRecipient[]>(API_ENDPOINTS.BEASISWA.RECIPIENTS, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  createRecipient: async (data: RecipientInput): Promise<ApiResponse<ScholarshipRecipient>> => {
    const body = { ...data, kewajiban_jam: toWholeHours(data.kewajiban_jam) };
    if (isDemoMode()) {
      // Aturan yang sama dengan server (beasiswa_access_usecase.go).
      if (!(body.kewajiban_jam > 0)) throw new Error('Kewajiban jam karya harus lebih dari 0.');
      const sameText = (a?: string, b?: string) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
      const duplicate = localRecipients().find(
        (r) =>
          r.status !== 'DICABUT' &&
          sameText(r.mahasiswa_nim, data.mahasiswa_nim) &&
          sameText(r.jenis_beasiswa, data.jenis_beasiswa) &&
          sameText(r.periode, data.periode)
      );
      if (duplicate) {
        throw new Error(`Mahasiswa ${data.mahasiswa_nim} sudah terdaftar sebagai penerima ${data.jenis_beasiswa} periode ${data.periode}.`);
      }
      const rec: ScholarshipRecipient = {
        ...body,
        id: `bea-${Date.now()}`,
        program_studi: data.program_studi || 'Sistem Informasi',
        jam_terverifikasi: 0,
        jam_menunggu: 0,
        status: 'AKTIF',
        dosen_verifikator_id: data.dosen_verifikator_id || '',
        is_berisiko: false,
        created_at: new Date().toISOString(),
      };
      storageSync.prepend(STORAGE_KEYS.BEASISWA_RECIPIENTS, rec, mockScholarshipRecipients);
      return localResponse(rec, 'Mode demo: penerima disimpan lokal');
    }
    return apiRequest<ScholarshipRecipient>(API_ENDPOINTS.BEASISWA.RECIPIENT_CREATE, { method: 'POST', body });
  },

  updateRecipientStatus: async (id: string, status: ScholarshipStatus): Promise<ApiResponse<ScholarshipRecipient>> => {
    if (isDemoMode()) {
      const current = localRecipients().find((r) => r.id === id);
      if (!current) throw new Error('Penerima beasiswa tidak ditemukan.');
      if (current.status !== status) {
        if (current.status === 'SELESAI') throw new Error('Beasiswa yang sudah SELESAI tidak dapat diubah statusnya.');
        if (status === 'SELESAI' && !(current.kewajiban_jam > 0 && current.jam_terverifikasi >= current.kewajiban_jam)) {
          throw new Error(
            `Status SELESAI hanya untuk penerima yang kewajiban jamnya terpenuhi (${current.jam_terverifikasi} dari ${current.kewajiban_jam} jam terverifikasi).`
          );
        }
      }
      const list = storageSync.update<ScholarshipRecipient>(
        STORAGE_KEYS.BEASISWA_RECIPIENTS,
        id,
        { status },
        mockScholarshipRecipients
      );
      const found = list.find((r) => r.id === id);
      if (!found) throw new Error('Penerima beasiswa tidak ditemukan.');
      return localResponse(found, 'Mode demo: status diperbarui lokal');
    }
    return apiRequest<ScholarshipRecipient>(API_ENDPOINTS.BEASISWA.RECIPIENT_STATUS(id), {
      method: 'PATCH',
      body: { status },
    });
  },

  getWorkLogs: async (params?: {
    penerima_id?: string;
    mahasiswa_nim?: string;
    status?: string;
  }): Promise<ApiResponse<ScholarshipWorkLog[]>> => {
    if (isDemoMode()) {
      const list = localLogs().filter(
        (l) =>
          (!params?.penerima_id || (l.penerima_id || l.recipient_id) === params.penerima_id) &&
          (!params?.mahasiswa_nim || l.mahasiswa_nim === params.mahasiswa_nim) &&
          (!params?.status || l.status === params.status)
      );
      return localResponse(list);
    }
    const res = await apiRequest<ScholarshipWorkLog[]>(API_ENDPOINTS.BEASISWA.LOGS, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  /** NIM & nama mahasiswa disalin server dari data penerima; tidak perlu dikirim. */
  createWorkLog: async (
    data: WorkLogInput & { penerima_id: string; mahasiswa_nim?: string; mahasiswa_nama?: string }
  ): Promise<ApiResponse<ScholarshipWorkLog>> => {
    const body = { ...data, jumlah_jam: toWholeHours(data.jumlah_jam) };
    if (isDemoMode()) {
      const recipient = localRecipients().find((r) => r.id === data.penerima_id);
      if (!recipient) throw new Error('Data penerima beasiswa tidak ditemukan.');
      if (recipient.status !== 'AKTIF') throw new Error('Beasiswa tidak aktif; log jam karya tidak dapat ditambahkan.');
      const log: ScholarshipWorkLog = {
        ...body,
        id: `jk-${Date.now()}`,
        mahasiswa_nim: recipient.mahasiswa_nim,
        mahasiswa_nama: recipient.mahasiswa_nama,
        status: 'MENUNGGU',
        created_at: new Date().toISOString(),
      };
      storageSync.prepend(STORAGE_KEYS.BEASISWA_LOGS, log, mockScholarshipWorkLogs);
      recalcLocalRecipient(data.penerima_id);
      return localResponse(log, 'Mode demo: log disimpan lokal');
    }
    return apiRequest<ScholarshipWorkLog>(API_ENDPOINTS.BEASISWA.LOG_CREATE, { method: 'POST', body });
  },

  /** Mengubah log MENUNGGU/DITOLAK; status kembali MENUNGGU untuk diverifikasi ulang. */
  updateWorkLog: async (id: string, data: WorkLogInput): Promise<ApiResponse<ScholarshipWorkLog>> => {
    const body = { ...data, jumlah_jam: toWholeHours(data.jumlah_jam) };
    if (isDemoMode()) {
      const current = localLogs().find((l) => l.id === id);
      if (!current) throw new Error('Log jam karya tidak ditemukan.');
      if (current.status === 'TERVERIFIKASI') throw new Error('Log yang sudah terverifikasi tidak dapat diubah.');
      const list = storageSync.update<ScholarshipWorkLog>(
        STORAGE_KEYS.BEASISWA_LOGS,
        id,
        { ...body, status: 'MENUNGGU', catatan_verifikator: undefined, diverifikasi_at: undefined },
        mockScholarshipWorkLogs
      );
      recalcLocalRecipient(current.penerima_id || current.recipient_id);
      return localResponse(list.find((l) => l.id === id) as ScholarshipWorkLog, 'Mode demo: log diperbarui lokal');
    }
    return apiRequest<ScholarshipWorkLog>(API_ENDPOINTS.BEASISWA.LOG_UPDATE(id), { method: 'PUT', body });
  },

  verifyWorkLog: async (id: string, payload: VerifyWorkLogInput): Promise<ApiResponse<ScholarshipWorkLog>> => {
    if (isDemoMode()) {
      const current = localLogs().find((l) => l.id === id);
      if (!current) throw new Error('Log jam karya tidak ditemukan.');
      if (current.status !== 'MENUNGGU') throw new Error('Hanya log berstatus MENUNGGU yang dapat diverifikasi.');
      const list = storageSync.update<ScholarshipWorkLog>(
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
      recalcLocalRecipient(current.penerima_id || current.recipient_id);
      return localResponse(list.find((l) => l.id === id) as ScholarshipWorkLog, 'Mode demo: verifikasi disimpan lokal');
    }
    return apiRequest<ScholarshipWorkLog>(API_ENDPOINTS.BEASISWA.LOG_VERIFY(id), { method: 'POST', body: payload });
  },

  getRecap: async (): Promise<ApiResponse<BeasiswaRecapData>> => {
    if (!isDemoMode()) {
      return apiRequest<BeasiswaRecapData>(API_ENDPOINTS.BEASISWA.RECAP);
    }
    const recs = localRecipients();
    const logs = localLogs();
    return localResponse({
      total_penerima: recs.length,
      aktif: recs.filter((r) => r.status === 'AKTIF').length,
      selesai: recs.filter((r) => r.status === 'SELESAI').length,
      berisiko: recs.filter((r) => r.is_berisiko).length,
      total_jam_terverifikasi: recs.reduce((acc, r) => acc + r.jam_terverifikasi, 0),
      log_menunggu: logs.filter((l) => l.status === 'MENUNGGU').length,
    });
  },
};
