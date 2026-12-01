import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockStudentCertificates,
  mockCertificateBatchStats,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type { StudentCertificate, CertificateBatchStat } from '@/lib/types';

export interface SertifikatRecapData {
  total_sertifikat: number;
  terverifikasi: number;
  menunggu: number;
  ditolak: number;
  segera_kedaluwarsa: number;
  sudah_kedaluwarsa: number;
  batch_stats: CertificateBatchStat[];
}

export const sertifikatService = {
  getCertificates: async (params?: { kategori?: string; status?: string; nim?: string }): Promise<ApiResponse<StudentCertificate[]>> => {
    try {
      const res = await apiRequest<StudentCertificate[]>(API_ENDPOINTS.SERTIFIKAT.LIST, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.CERTIFICATES, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<StudentCertificate[]>(STORAGE_KEYS.CERTIFICATES, mockStudentCertificates);
    return { success: true, message: 'OK', data: local };
  },

  createCertificate: async (data: Partial<StudentCertificate>): Promise<ApiResponse<StudentCertificate>> => {
    const newCert: StudentCertificate = {
      id: data.id || `cert-${Date.now()}`,
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      kategori: data.kategori || 'BAHASA',
      jenis_sertifikasi: data.jenis_sertifikasi || '',
      lembaga_penerbit: data.lembaga_penerbit || '',
      nomor_sertifikat: data.nomor_sertifikat || '',
      skor_level: data.skor_level || '',
      nilai_numerik: data.nilai_numerik,
      tanggal_terbit: data.tanggal_terbit || new Date().toISOString().split('T')[0],
      tanggal_kedaluwarsa: data.tanggal_kedaluwarsa,
      is_seumur_hidup: Boolean(data.is_seumur_hidup),
      berkas_url: data.berkas_url || '/docs/sertifikat.pdf',
      berkas_nama: data.berkas_nama,
      berkas_ukuran: data.berkas_ukuran,
      status: data.status || 'MENUNGGU',
      is_kedaluwarsa: false,
      is_segera_kedaluwarsa: false,
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.CERTIFICATES, newCert, mockStudentCertificates);
    try {
      return await apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.CREATE, {
        method: 'POST',
        body: newCert,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Sertifikat berhasil disimpan', data: newCert };
    }
  },

  verifyCertificate: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; alasan_penolakan?: string; catatan_perbaikan?: string; verifikator_nama?: string }
  ): Promise<ApiResponse<StudentCertificate>> => {
    const updated = storageSync.update(
      STORAGE_KEYS.CERTIFICATES,
      id,
      {
        status: payload.status,
        alasan_penolakan: payload.alasan_penolakan,
        catatan_perbaikan: payload.catatan_perbaikan,
        diverifikasi_oleh: payload.verifikator_nama,
        diverifikasi_at: new Date().toISOString(),
      },
      mockStudentCertificates
    );
    try {
      return await apiRequest<StudentCertificate>(API_ENDPOINTS.SERTIFIKAT.VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((c) => c.id === id) || updated[0];
      return { success: true, message: 'Verifikasi sertifikat disimpan', data: found };
    }
  },

  getRecap: async (): Promise<ApiResponse<SertifikatRecapData>> => {
    try {
      const res = await apiRequest<SertifikatRecapData>(API_ENDPOINTS.SERTIFIKAT.RECAP);
      if (res.data) return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const certs = storageSync.get<StudentCertificate[]>(STORAGE_KEYS.CERTIFICATES, mockStudentCertificates);
    return {
      success: true,
      message: 'OK',
      data: {
        total_sertifikat: certs.length,
        terverifikasi: certs.filter((c) => c.status === 'TERVERIFIKASI').length,
        menunggu: certs.filter((c) => c.status === 'MENUNGGU').length,
        ditolak: certs.filter((c) => c.status === 'DITOLAK').length,
        segera_kedaluwarsa: certs.filter((c) => c.is_segera_kedaluwarsa).length,
        sudah_kedaluwarsa: certs.filter((c) => c.is_kedaluwarsa).length,
        batch_stats: mockCertificateBatchStats,
      },
    };
  },
};
