import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockClassPerwalianReports, mockDosenWaliSessions } from '@/lib/mock-data';
import { currentAcademicYear, currentSemester } from '@/lib/academic-period';
import type { ApiResponse } from '@/lib/types/api';
import type { ClassPerwalianReport, DosenWaliSessionReport } from '@/lib/types';

// Modul 1 - Laporan Perwalian.
// Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
// error backend diteruskan ke pemanggil apa adanya.

export interface PerwalianRecapData {
  total_laporan_kelas: number;
  terverifikasi: number;
  menunggu_verifikasi: number;
  belum_mengisi: number;
  total_sesi_bimbingan: number;
  sesi_selesai: number;
  isu_berulang: string[];
}

export type ClassReportInput = Pick<
  ClassPerwalianReport,
  | 'kelas'
  | 'angkatan'
  | 'kondisi_umum'
  | 'kendala_akademik'
  | 'kendala_non_akademik'
  | 'aspirasi_mahasiswa'
  | 'mahasiswa_perhatian'
  | 'status'
> &
  Partial<
    Pick<
      ClassPerwalianReport,
      'semester' | 'tahun_akademik' | 'ketua_kelas_nim' | 'ketua_kelas_nama' | 'dosen_wali_id' | 'dosen_wali_nama'
    >
  >;

const localReports = () =>
  storageSync.get<ClassPerwalianReport[]>(STORAGE_KEYS.PERWALIAN_REPORTS, mockClassPerwalianReports);
const localSessions = () =>
  storageSync.get<DosenWaliSessionReport[]>(STORAGE_KEYS.PERWALIAN_SESSIONS, mockDosenWaliSessions);

export const perwalianService = {
  getClassReports: async (params?: { kelas?: string; status?: string }): Promise<ApiResponse<ClassPerwalianReport[]>> => {
    if (isDemoMode()) {
      const list = localReports().filter(
        (r) => (!params?.kelas || r.kelas === params.kelas) && (!params?.status || r.status === params.status)
      );
      return localResponse(list);
    }
    const res = await apiRequest<ClassPerwalianReport[]>(API_ENDPOINTS.PERWALIAN.CLASS_LIST, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  createClassReport: async (data: ClassReportInput): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (isDemoMode()) {
      const now = new Date().toISOString();
      const report: ClassPerwalianReport = {
        id: `pw-${Date.now()}`,
        semester: currentSemester(),
        tahun_akademik: currentAcademicYear(),
        ketua_kelas_nim: '',
        ketua_kelas_nama: '',
        dosen_wali_id: '',
        dosen_wali_nama: '',
        ...data,
        status: data.status === 'DRAF' ? 'DRAF' : 'TERKIRIM',
        created_at: now,
        updated_at: now,
      };
      // Sama dengan backend: satu laporan per kelas per semester.
      const same = (a?: string, b?: string) => (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();
      if (localReports().some((r) => same(r.kelas, report.kelas) && same(r.semester, report.semester) && same(r.tahun_akademik, report.tahun_akademik))) {
        throw new Error(`Laporan kelas ${report.kelas} untuk semester ini sudah ada; perbarui laporan tersebut.`);
      }
      storageSync.prepend(STORAGE_KEYS.PERWALIAN_REPORTS, report, mockClassPerwalianReports);
      return localResponse(report, 'Mode demo: laporan disimpan lokal');
    }
    // id, NIM ketua kelas & dosen wali ditentukan server dari sesi login.
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_CREATE, { method: 'POST', body: data });
  },

  updateClassReport: async (id: string, data: ClassReportInput): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (isDemoMode()) {
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (current.status === 'TERVERIFIKASI') throw new Error('Laporan yang sudah diverifikasi tidak dapat diubah.');
      if (current.status === 'TERKIRIM') throw new Error('Laporan sedang ditinjau Dosen Wali dan belum dapat diubah.');
      const patch: Partial<ClassPerwalianReport> = { ...data, updated_at: new Date().toISOString() };
      const list = storageSync.update(STORAGE_KEYS.PERWALIAN_REPORTS, id, patch, mockClassPerwalianReports);
      return localResponse(list.find((r) => r.id === id) as ClassPerwalianReport, 'Mode demo: laporan diperbarui lokal');
    }
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_UPDATE(id), { method: 'PUT', body: data });
  },

  /** Keputusan Dosen Wali: TERVERIFIKASI, atau REVISI (dikembalikan ke Ketua Kelas, catatan wajib). */
  verifyClassReport: async (
    id: string,
    catatan: string,
    keputusan: 'TERVERIFIKASI' | 'REVISI' = 'TERVERIFIKASI'
  ): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (keputusan === 'REVISI' && !catatan.trim()) {
      throw new Error('Catatan revisi wajib diisi agar Ketua Kelas tahu bagian yang perlu diperbaiki.');
    }
    if (isDemoMode()) {
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (current.status !== 'TERKIRIM') throw new Error('Hanya laporan berstatus TERKIRIM yang dapat diputuskan.');
      const now = new Date().toISOString();
      const list = storageSync.update<ClassPerwalianReport>(
        STORAGE_KEYS.PERWALIAN_REPORTS,
        id,
        keputusan === 'TERVERIFIKASI'
          ? { status: 'TERVERIFIKASI', catatan_verifikasi_dosen: catatan, diverifikasi_at: now, updated_at: now }
          : { status: 'REVISI', catatan_verifikasi_dosen: catatan.trim(), updated_at: now },
        mockClassPerwalianReports
      );
      return localResponse(list.find((r) => r.id === id) as ClassPerwalianReport, 'Mode demo: keputusan disimpan lokal');
    }
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_VERIFY(id), {
      method: 'PATCH',
      body: { catatan, keputusan },
    });
  },

  getAdvisorSessions: async (params?: { kelas?: string; status?: string }): Promise<ApiResponse<DosenWaliSessionReport[]>> => {
    if (isDemoMode()) {
      const list = localSessions().filter(
        (s) => (!params?.kelas || s.kelas === params.kelas) && (!params?.status || s.status === params.status)
      );
      return localResponse(list);
    }
    const res = await apiRequest<DosenWaliSessionReport[]>(API_ENDPOINTS.PERWALIAN.SESSION_LIST, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  createAdvisorSession: async (
    data: Omit<DosenWaliSessionReport, 'id' | 'dosen_wali_id' | 'created_at'> & { dosen_wali_id?: string }
  ): Promise<ApiResponse<DosenWaliSessionReport>> => {
    if (isDemoMode()) {
      const session: DosenWaliSessionReport = {
        ...data,
        id: `ses-${Date.now()}`,
        dosen_wali_id: data.dosen_wali_id || '',
        created_at: new Date().toISOString(),
      };
      storageSync.prepend(STORAGE_KEYS.PERWALIAN_SESSIONS, session, mockDosenWaliSessions);
      return localResponse(session, 'Mode demo: notulen disimpan lokal');
    }
    return apiRequest<DosenWaliSessionReport>(API_ENDPOINTS.PERWALIAN.SESSION_CREATE, { method: 'POST', body: data });
  },

  getRecap: async (): Promise<ApiResponse<PerwalianRecapData>> => {
    if (!isDemoMode()) {
      return apiRequest<PerwalianRecapData>(API_ENDPOINTS.PERWALIAN.RECAP);
    }
    const reports = localReports();
    const sessions = localSessions();
    return localResponse({
      total_laporan_kelas: reports.length,
      terverifikasi: reports.filter((r) => r.status === 'TERVERIFIKASI').length,
      menunggu_verifikasi: reports.filter((r) => r.status === 'TERKIRIM').length,
      belum_mengisi: reports.filter((r) => r.status === 'BELUM' || r.status === 'DRAF').length,
      total_sesi_bimbingan: sessions.length,
      sesi_selesai: sessions.filter((s) => s.status === 'SELESAI').length,
      isu_berulang: [],
    });
  },
};
