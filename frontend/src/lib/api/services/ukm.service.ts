import { apiRequest } from '../client';
import { currentAcademicYear } from '@/lib/academic-period';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockUkmDirectories,
  mockUkmMemberships,
  mockUkmParticipationStats,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import { fetchDosenOptions, type DosenOption } from './dosen-options';
import type {
  UkmDirectory,
  UkmMembership,
  UkmParticipationStats,
} from '@/lib/types';

// Modul 4 - Unit Kegiatan Mahasiswa.
// Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
// error backend diteruskan ke pemanggil apa adanya.

const localDirectories = () => storageSync.get<UkmDirectory[]>(STORAGE_KEYS.UKM_DIRECTORIES, mockUkmDirectories);
const localMemberships = () => storageSync.get<UkmMembership[]>(STORAGE_KEYS.UKM_MEMBERSHIPS, mockUkmMemberships);

async function listFromApi<T>(endpoint: string, params?: Record<string, unknown>): Promise<ApiResponse<T[]>> {
  const res = await apiRequest<T[]>(endpoint, { params });
  return { ...res, data: Array.isArray(res.data) ? res.data : [] };
}

/** Buang id buatan klien; server yang menentukan id. */
function withoutId<T extends { id?: string }>(data: T): Omit<T, 'id'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _ignored, ...rest } = data;
  return rest;
}

export const ukmService = {
  /** Akun aktif berperan Dosen Pembina. */
  getPembinaOptions: (): Promise<ApiResponse<DosenOption[]>> =>
    fetchDosenOptions(API_ENDPOINTS.UKM.PEMBINA_OPTIONS),

  getDirectories: async (params?: { kategori?: string; status?: string }): Promise<ApiResponse<UkmDirectory[]>> => {
    if (!isDemoMode()) return listFromApi<UkmDirectory>(API_ENDPOINTS.UKM.DIRECTORIES, params);
    return localResponse(
      localDirectories().filter(
        (d) => (!params?.kategori || d.kategori === params.kategori) && (!params?.status || d.status_aktif === params.status)
      )
    );
  },

  createDirectory: async (data: Partial<UkmDirectory>): Promise<ApiResponse<UkmDirectory>> => {
    if (!isDemoMode()) {
      return apiRequest<UkmDirectory>(API_ENDPOINTS.UKM.DIRECTORY_CREATE, { method: 'POST', body: withoutId(data) });
    }
    const newDir: UkmDirectory = {
      id: `ukm-${Date.now()}`,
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
    return localResponse(newDir, 'Mode demo: direktori UKM disimpan lokal');
  },

  updateDirectory: async (id: string, data: Partial<UkmDirectory>): Promise<ApiResponse<UkmDirectory>> => {
    if (!isDemoMode()) {
      return apiRequest<UkmDirectory>(API_ENDPOINTS.UKM.DIRECTORY_UPDATE(id), { method: 'PUT', body: withoutId(data) });
    }
    const list = storageSync.update(STORAGE_KEYS.UKM_DIRECTORIES, id, data, mockUkmDirectories);
    const found = list.find((d) => d.id === id);
    if (!found) throw new Error('Direktori UKM tidak ditemukan.');
    return localResponse(found, 'Mode demo: direktori UKM diperbarui lokal');
  },

  getMemberships: async (params?: { ukm_id?: string; nim?: string; status?: string }): Promise<ApiResponse<UkmMembership[]>> => {
    if (!isDemoMode()) return listFromApi<UkmMembership>(API_ENDPOINTS.UKM.MEMBERSHIPS, params);
    return localResponse(
      localMemberships().filter(
        (m) =>
          (!params?.ukm_id || m.ukm_id === params.ukm_id) &&
          (!params?.nim || m.mahasiswa_nim === params.nim) &&
          (!params?.status || m.status === params.status)
      )
    );
  },

  createMembership: async (data: Partial<UkmMembership>): Promise<ApiResponse<UkmMembership>> => {
    if (!isDemoMode()) {
      return apiRequest<UkmMembership>(API_ENDPOINTS.UKM.MEMBERSHIP_CREATE, { method: 'POST', body: withoutId(data) });
    }
    const newMem: UkmMembership = {
      id: `mem-${Date.now()}`,
      ukm_id: data.ukm_id || '',
      ukm_nama: data.ukm_nama || '',
      mahasiswa_nim: data.mahasiswa_nim || '',
      mahasiswa_nama: data.mahasiswa_nama || '',
      angkatan: data.angkatan || 2023,
      jabatan: data.jabatan || 'ANGGOTA',
      periode_kepengurusan: data.periode_kepengurusan || currentAcademicYear(),
      status: 'MENUNGGU',
      catatan: data.catatan,
      created_at: new Date().toISOString(),
    };
    // Sama dengan backend: tidak boleh mendaftar dua kali ke UKM yang sama.
    const existing = localMemberships().find(
      (m) => m.ukm_id === newMem.ukm_id && m.mahasiswa_nim === newMem.mahasiswa_nim && (m.status === 'MENUNGGU' || m.status === 'TERVERIFIKASI')
    );
    if (existing) {
      throw new Error(
        existing.status === 'MENUNGGU'
          ? 'Pendaftaran ke UKM ini masih menunggu verifikasi Dosen Pembina.'
          : 'Anda sudah terdaftar sebagai anggota UKM ini.'
      );
    }
    storageSync.prepend(STORAGE_KEYS.UKM_MEMBERSHIPS, newMem, mockUkmMemberships);
    return localResponse(newMem, 'Mode demo: pendaftaran keanggotaan disimpan lokal');
  },

  verifyMembership: async (
    id: string,
    payload: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan?: string; diverifikasi_oleh?: string }
  ): Promise<ApiResponse<UkmMembership>> => {
    if (!isDemoMode()) {
      return apiRequest<UkmMembership>(API_ENDPOINTS.UKM.MEMBERSHIP_VERIFY(id), { method: 'POST', body: payload });
    }
    const previous = localMemberships().find((m) => m.id === id);
    if (!previous) throw new Error('Data keanggotaan tidak ditemukan.');
    const updated = storageSync.update<UkmMembership>(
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
    const target = updated.find((m) => m.id === id) as UkmMembership;

    // Sinkronkan jumlah anggota aktif di direktori lokal saat status berubah ke/dari TERVERIFIKASI
    if (previous.status !== payload.status) {
      const delta = payload.status === 'TERVERIFIKASI' ? 1 : previous.status === 'TERVERIFIKASI' ? -1 : 0;
      if (delta !== 0) {
        storageSync.set(
          STORAGE_KEYS.UKM_DIRECTORIES,
          localDirectories().map((d) =>
            d.id === target.ukm_id ? { ...d, jumlah_anggota_aktif: Math.max(0, d.jumlah_anggota_aktif + delta) } : d
          )
        );
      }
    }
    return localResponse(target, 'Mode demo: verifikasi keanggotaan disimpan lokal');
  },

  getRecap: async (): Promise<ApiResponse<UkmParticipationStats[]>> => {
    if (!isDemoMode()) return listFromApi<UkmParticipationStats>(API_ENDPOINTS.UKM.RECAP);
    return localResponse(mockUkmParticipationStats);
  },
};
