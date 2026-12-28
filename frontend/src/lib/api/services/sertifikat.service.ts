import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { toISODate } from '@/lib/period-scope';
import {
  mockStudentCertificates,
  mockCertificateBatchStats,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type { StudentCertificate, CertificateBatchStat } from '@/lib/types';

// Modul 6 - Sertifikat Bahasa & Profesi.
// Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
// error backend diteruskan ke pemanggil apa adanya (tidak disamarkan).

export interface SertifikatRecapData {
  total_sertifikat: number;
  terverifikasi: number;
  menunggu: number;
  ditolak: number;
  segera_kedaluwarsa: number;
  sudah_kedaluwarsa: number;
  batch_stats: CertificateBatchStat[];
}

export interface VerifyCertificateInput {
  status: 'TERVERIFIKASI' | 'DITOLAK';
  alasan_penolakan?: string;
  catatan_perbaikan?: string;
  verifikator_nama?: string;
}

// Sama dengan aturan server: sertifikat kedaluwarsa bila tanggalnya sudah lewat
// (hari terakhir masih berlaku), dan segera kedaluwarsa bila sisa 30 hari atau kurang.
const BATAS_SEGERA_KEDALUWARSA = 30;

function withMasaBerlaku(c: StudentCertificate): StudentCertificate {
  const exp = (c.tanggal_kedaluwarsa || '').slice(0, 10);
  if (c.is_seumur_hidup || !/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
    return { ...c, is_kedaluwarsa: false, is_segera_kedaluwarsa: false };
  }
  const now = new Date();
  const batas = new Date(now.getFullYear(), now.getMonth(), now.getDate() + BATAS_SEGERA_KEDALUWARSA);
  const kedaluwarsa = exp < toISODate(now);
  return { ...c, is_kedaluwarsa: kedaluwarsa, is_segera_kedaluwarsa: !kedaluwarsa && exp <= toISODate(batas) };
}

// Mode demo menghitung masa berlaku saat dibaca, seperti server.
const localCertificates = () =>
  storageSync.get<StudentCertificate[]>(STORAGE_KEYS.CERTIFICATES, mockStudentCertificates).map(withMasaBerlaku);

/** Hanya isian milik mahasiswa yang dikirim; status verifikasi diatur server. */
function toCertificateBody(data: Partial<StudentCertificate>) {
  return {
    mahasiswa_nim: data.mahasiswa_nim,
    mahasiswa_nama: data.mahasiswa_nama,
    angkatan: data.angkatan,
    kategori: data.kategori,
    jenis_sertifikasi: data.jenis_sertifikasi,
    lembaga_penerbit: data.lembaga_penerbit,
    nomor_sertifikat: data.nomor_sertifikat,
    skor_level: data.skor_level,
    nilai_numerik: data.nilai_numerik,
    tanggal_terbit: data.tanggal_terbit,
    tanggal_kedaluwarsa: data.tanggal_kedaluwarsa,
    is_seumur_hidup: Boolean(data.is_seumur_hidup),
    berkas_url: data.berkas_url,
    berkas_nama: data.berkas_nama,
    berkas_ukuran: data.berkas_ukuran,
    status: data.status === 'DRAF' ? 'DRAF' : 'MENUNGGU',
  };
}

function findLocal(id: string): StudentCertificate {
  const found = localCertificates().find((c) => c.id === id);
  if (!found) throw new ApiError(404, 'Sertifikat tidak ditemukan.');
  return found;
}

export const sertifikatService = {
  getCertificates: async (params?: { kategori?: string; status?: string; nim?: string }): Promise<ApiResponse<StudentCertificate[]>> => {
    if (!isDemoMode()) {
      const res = await apiRequest<StudentCertificate[]>(API_ENDPOINTS.SERTIFIKAT.LIST, { params });
      return { ...res, data: Array.isArray(res.data) ? res.data : [] };
    }
    return localResponse(
      localCertificates().filter(
        (c) =>
          (!params?.kategori || c.kategori === params.kategori) &&
          (!params?.status || c.status === params.status) &&
          (!params?.nim || c.mahasiswa_nim === params.nim)
      )
    );
  },

  createCertificate: async (data: Partial<StudentCertificate>): Promise<ApiResponse<StudentCertificate>> => {
    if (!isDemoMode()) {
      return apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.CREATE, {
        method: 'POST',
        body: toCertificateBody(data),
      });
    }
    const now = new Date().toISOString();
    const newCert: StudentCertificate = {
      ...(toCertificateBody(data) as Omit<StudentCertificate, 'id' | 'created_at'>),
      id: `cert-${Date.now()}`,
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      kategori: data.kategori || 'BAHASA',
      jenis_sertifikasi: data.jenis_sertifikasi || '',
      lembaga_penerbit: data.lembaga_penerbit || '',
      nomor_sertifikat: data.nomor_sertifikat || '',
      skor_level: data.skor_level || '',
      tanggal_terbit: data.tanggal_terbit || now.split('T')[0],
      berkas_url: data.berkas_url || '',
      is_kedaluwarsa: false,
      is_segera_kedaluwarsa: false,
      created_at: now,
      updated_at: now,
    };
    storageSync.prepend(STORAGE_KEYS.CERTIFICATES, newCert, mockStudentCertificates);
    return localResponse(withMasaBerlaku(newCert), 'Sertifikat berhasil disimpan (mode demo)');
  },

  updateCertificate: async (id: string, data: Partial<StudentCertificate>): Promise<ApiResponse<StudentCertificate>> => {
    if (!isDemoMode()) {
      return apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.UPDATE(id), {
        method: 'PUT',
        body: toCertificateBody(data),
      });
    }
    const existing = findLocal(id);
    if (existing.status !== 'DRAF' && existing.status !== 'DITOLAK') {
      throw new ApiError(409, 'Hanya sertifikat berstatus DRAF atau DITOLAK yang dapat diubah.');
    }
    const patch: Partial<StudentCertificate> = {
      ...toCertificateBody(data),
      mahasiswa_nim: existing.mahasiswa_nim,
      alasan_penolakan: undefined,
      catatan_perbaikan: undefined,
      diverifikasi_oleh: undefined,
      diverifikasi_at: undefined,
      updated_at: new Date().toISOString(),
    } as Partial<StudentCertificate>;
    const updated = storageSync.update(STORAGE_KEYS.CERTIFICATES, id, patch, mockStudentCertificates);
    return localResponse(withMasaBerlaku(updated.find((c) => c.id === id) || { ...existing, ...patch }), 'Sertifikat diperbarui (mode demo)');
  },

  deleteCertificate: async (id: string): Promise<ApiResponse<null>> => {
    if (!isDemoMode()) {
      return apiRequest<null>(API_ENDPOINTS.SERTIFIKAT.DELETE(id), { method: 'DELETE' });
    }
    const existing = findLocal(id);
    if (existing.status !== 'DRAF') {
      throw new ApiError(409, 'Hanya draf sertifikat yang dapat dihapus.');
    }
    storageSync.remove<StudentCertificate>(STORAGE_KEYS.CERTIFICATES, id, mockStudentCertificates);
    return localResponse(null, 'Draf sertifikat dihapus (mode demo)');
  },

  verifyCertificate: async (id: string, payload: VerifyCertificateInput): Promise<ApiResponse<StudentCertificate>> => {
    if (!isDemoMode()) {
      return apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    }
    if (payload.status === 'DITOLAK' && !payload.alasan_penolakan?.trim()) {
      throw new ApiError(400, 'Alasan penolakan wajib diisi saat menolak sertifikat.');
    }
    const existing = findLocal(id);
    if (existing.status !== 'MENUNGGU') {
      throw new ApiError(409, 'Hanya sertifikat berstatus MENUNGGU yang dapat diverifikasi.');
    }
    const isApprove = payload.status === 'TERVERIFIKASI';
    const now = new Date().toISOString();
    const updated = storageSync.update(
      STORAGE_KEYS.CERTIFICATES,
      id,
      {
        status: payload.status,
        alasan_penolakan: isApprove ? undefined : payload.alasan_penolakan,
        catatan_perbaikan: isApprove ? undefined : payload.catatan_perbaikan,
        diverifikasi_oleh: payload.verifikator_nama,
        diverifikasi_at: now,
        updated_at: now,
      },
      mockStudentCertificates
    );
    return localResponse(withMasaBerlaku(updated.find((c) => c.id === id) || existing), 'Verifikasi sertifikat disimpan (mode demo)');
  },

  /** Pengingat perpanjangan untuk sertifikat terverifikasi yang segera/sudah kedaluwarsa; muncul di beranda mahasiswa. */
  sendExpiryReminder: async (id: string): Promise<ApiResponse<StudentCertificate>> => {
    if (!isDemoMode()) {
      return apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.REMINDER(id), { method: 'POST' });
    }
    const existing = findLocal(id);
    if (existing.status !== 'TERVERIFIKASI') {
      throw new ApiError(409, 'Pengingat hanya untuk sertifikat yang sudah terverifikasi.');
    }
    if (!existing.is_kedaluwarsa && !existing.is_segera_kedaluwarsa) {
      throw new ApiError(409, `Sertifikat ini masih berlaku lebih dari ${BATAS_SEGERA_KEDALUWARSA} hari, pengingat belum diperlukan.`);
    }
    if (existing.notifikasi_kedaluwarsa_terkirim) {
      throw new ApiError(409, 'Pengingat untuk sertifikat ini sudah pernah dikirim.');
    }
    const now = new Date().toISOString();
    const patch = { notifikasi_kedaluwarsa_terkirim: true, tanggal_notifikasi_kedaluwarsa: now, updated_at: now };
    storageSync.update(STORAGE_KEYS.CERTIFICATES, id, patch, mockStudentCertificates);
    return localResponse({ ...existing, ...patch }, 'Pengingat dicatat (mode demo)');
  },

  getRecap: async (): Promise<ApiResponse<SertifikatRecapData>> => {
    if (!isDemoMode()) {
      const res = await apiRequest<SertifikatRecapData>(API_ENDPOINTS.SERTIFIKAT.RECAP);
      if (!res.data) throw new ApiError(500, 'Server tidak mengembalikan rekap sertifikat.');
      return { ...res, data: { ...res.data, batch_stats: res.data.batch_stats || [] } };
    }
    const certs = localCertificates();
    // Masa berlaku dipantau untuk sertifikat sah saja, sama seperti server.
    const verified = certs.filter((c) => c.status === 'TERVERIFIKASI');
    return localResponse({
      total_sertifikat: certs.length,
      terverifikasi: verified.length,
      menunggu: certs.filter((c) => c.status === 'MENUNGGU').length,
      ditolak: certs.filter((c) => c.status === 'DITOLAK').length,
      segera_kedaluwarsa: verified.filter((c) => c.is_segera_kedaluwarsa).length,
      sudah_kedaluwarsa: verified.filter((c) => c.is_kedaluwarsa).length,
      batch_stats: mockCertificateBatchStats,
    });
  },
};
