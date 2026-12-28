import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockClassPerwalianReports, mockDosenWaliSessions } from '@/lib/mock-data';
import { currentAcademicYear, currentSemester } from '@/lib/academic-period';
import type { ApiResponse } from '@/lib/types/api';
import { fetchDosenOptions, type DosenOption } from './dosen-options';
import type { ClassPerwalianReport, DosenWaliSessionReport, Role } from '@/lib/types';

// Modul 1 - Laporan Perwalian.
// Mode demo (tanpa token): data di localStorage dengan aturan akses yang sama
// seperti backend. Mode login: hanya backend; error backend diteruskan apa adanya.

export interface PerwalianDemoActor {
  role?: Role;
  userId?: string;
  nim?: string;
}

export interface PerwalianRecapData {
  total_laporan_kelas: number;
  terverifikasi: number;
  menunggu_verifikasi: number;
  perlu_revisi?: number;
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

const sameText = (a?: string, b?: string) => (a || '').trim().toUpperCase() === (b || '').trim().toUpperCase();

const waktu = (s?: string) => (s ? Date.parse(s) || 0 : 0);

/**
 * Laporan terbaru yang sudah punya Dosen Wali untuk satu kelas. Aturannya sama
 * dengan server: yang dibuat paling akhir, lalu yang diperbarui paling akhir.
 */
function laporanWaliTerkini(reports: ClassPerwalianReport[], kelas: string): ClassPerwalianReport | undefined {
  let picked: ClassPerwalianReport | undefined;
  for (const r of reports) {
    if (!sameText(r.kelas, kelas) || !(r.dosen_wali_id || '').trim()) continue;
    const dibuat = waktu(r.created_at) - waktu(picked?.created_at);
    if (!picked || dibuat > 0 || (dibuat === 0 && waktu(r.updated_at) > waktu(picked.updated_at))) picked = r;
  }
  return picked;
}

function latestDosenWaliForClass(kelas: string): { id: string; nama: string } {
  const r = laporanWaliTerkini(localReports(), kelas);
  return r ? { id: r.dosen_wali_id, nama: r.dosen_wali_nama } : { id: '', nama: '' };
}

/** Kelas yang laporan terbarunya menunjuk Dosen Wali ini: hanya kelas ini yang boleh dicatat sesinya. */
function localKelasBinaan(dosenWaliId?: string): string[] {
  const id = (dosenWaliId || '').trim();
  if (!id) return [];
  const reports = localReports();
  const semuaKelas = Array.from(new Set(reports.map((r) => (r.kelas || '').trim().toUpperCase()).filter(Boolean)));
  return semuaKelas.filter((k) => laporanWaliTerkini(reports, k)?.dosen_wali_id === id).sort();
}

function assertPerwalianRole(actor: PerwalianDemoActor | undefined, allowed: Role[]) {
  if (actor?.role && !allowed.includes(actor.role)) {
    throw new Error('Akses ditolak: Anda tidak memiliki wewenang untuk tindakan ini.');
  }
}

export const perwalianService = {
  /** Akun aktif berperan Dosen Wali untuk penetapan oleh Kaprodi. */
  getDosenWaliOptions: (): Promise<ApiResponse<DosenOption[]>> =>
    fetchDosenOptions(API_ENDPOINTS.PERWALIAN.DOSEN_WALI_OPTIONS),

  getClassReports: async (
    params?: { kelas?: string; status?: string },
    actor?: PerwalianDemoActor
  ): Promise<ApiResponse<ClassPerwalianReport[]>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['KETUA_KELAS', 'DOSEN_WALI', 'KAPRODI']);
      let list = localReports().filter(
        (r) => (!params?.kelas || r.kelas === params.kelas) && (!params?.status || r.status === params.status)
      );
      if (actor?.role === 'KETUA_KELAS') {
        list = list.filter((r) => Boolean(actor.nim) && r.ketua_kelas_nim === actor.nim);
      } else if (actor?.role === 'DOSEN_WALI') {
        list = list.filter(
          (r) => r.status !== 'BELUM' && r.status !== 'DRAF' && Boolean(r.dosen_wali_id) && Boolean(actor.userId) && r.dosen_wali_id === actor.userId
        );
      }
      return localResponse(list);
    }
    const res = await apiRequest<ClassPerwalianReport[]>(API_ENDPOINTS.PERWALIAN.CLASS_LIST, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  createClassReport: async (data: ClassReportInput, actor?: PerwalianDemoActor): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['KETUA_KELAS']);
      const now = new Date().toISOString();
      const inherited = latestDosenWaliForClass(data.kelas);
      const report: ClassPerwalianReport = {
        id: `pw-${Date.now()}`,
        semester: currentSemester(),
        tahun_akademik: currentAcademicYear(),
        ketua_kelas_nim: actor?.nim || data.ketua_kelas_nim || '',
        ketua_kelas_nama: data.ketua_kelas_nama || '',
        ...data,
        // Dosen wali diwariskan dari laporan terakhir kelas yang sama; abaikan input client.
        dosen_wali_id: inherited.id,
        dosen_wali_nama: inherited.nama,
        status: data.status === 'DRAF' ? 'DRAF' : 'TERKIRIM',
        created_at: now,
        updated_at: now,
      };
      // Sama dengan backend: satu laporan per kelas per semester.
      if (localReports().some((r) => sameText(r.kelas, report.kelas) && sameText(r.semester, report.semester) && sameText(r.tahun_akademik, report.tahun_akademik))) {
        throw new Error(`Laporan kelas ${report.kelas} untuk semester ini sudah ada; perbarui laporan tersebut.`);
      }
      storageSync.prepend(STORAGE_KEYS.PERWALIAN_REPORTS, report, mockClassPerwalianReports);
      return localResponse(report, 'Mode demo: laporan disimpan lokal');
    }
    // id, NIM ketua kelas & dosen wali ditentukan server dari sesi login.
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_CREATE, { method: 'POST', body: data });
  },

  updateClassReport: async (id: string, data: ClassReportInput, actor?: PerwalianDemoActor): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['KETUA_KELAS']);
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (!actor?.nim || current.ketua_kelas_nim !== actor.nim) {
        throw new Error('Laporan ini bukan milik Anda.');
      }
      if (current.status === 'TERVERIFIKASI') throw new Error('Laporan yang sudah diverifikasi tidak dapat diubah.');
      if (current.status === 'TERKIRIM') throw new Error('Laporan sedang ditinjau Dosen Wali dan belum dapat diubah.');
      const patch: Partial<ClassPerwalianReport> = {
        ...data,
        dosen_wali_id: current.dosen_wali_id,
        dosen_wali_nama: current.dosen_wali_nama,
        updated_at: new Date().toISOString(),
      };
      const list = storageSync.update(STORAGE_KEYS.PERWALIAN_REPORTS, id, patch, mockClassPerwalianReports);
      return localResponse(list.find((r) => r.id === id) as ClassPerwalianReport, 'Mode demo: laporan diperbarui lokal');
    }
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_UPDATE(id), { method: 'PUT', body: data });
  },

  /** Keputusan Dosen Wali: TERVERIFIKASI, atau REVISI (dikembalikan ke Ketua Kelas, catatan wajib). */
  verifyClassReport: async (
    id: string,
    catatan: string,
    keputusan: 'TERVERIFIKASI' | 'REVISI' = 'TERVERIFIKASI',
    actor?: PerwalianDemoActor
  ): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (keputusan === 'REVISI' && !catatan.trim()) {
      throw new Error('Catatan revisi wajib diisi agar Ketua Kelas tahu bagian yang perlu diperbaiki.');
    }
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['DOSEN_WALI']);
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (!current.dosen_wali_id || !actor?.userId || current.dosen_wali_id !== actor.userId) {
        throw new Error('Laporan ini ditangani dosen wali lain atau belum ditetapkan.');
      }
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

  /** Pengingat dari Kaprodi/Dosen Wali untuk laporan kelas yang belum terverifikasi. */
  sendReminder: async (id: string, actor?: PerwalianDemoActor): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['KAPRODI', 'DOSEN_WALI']);
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (current.status === 'TERVERIFIKASI') throw new Error('Laporan sudah terverifikasi, pengingat tidak diperlukan.');
      const list = storageSync.update<ClassPerwalianReport>(
        STORAGE_KEYS.PERWALIAN_REPORTS,
        id,
        {
          pengingat_terakhir_at: new Date().toISOString(),
          pengingat_oleh: 'Mode demo',
          jumlah_pengingat: (current.jumlah_pengingat || 0) + 1,
        },
        mockClassPerwalianReports
      );
      return localResponse(list.find((r) => r.id === id) as ClassPerwalianReport, 'Mode demo: pengingat dicatat lokal');
    }
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_REMINDER(id), { method: 'POST' });
  },

  /** Penetapan Dosen Wali penanggung jawab laporan kelas (khusus Kaprodi). */
  assignDosenWali: async (
    id: string,
    dosenWaliId: string,
    dosenWaliNama: string,
    actor?: PerwalianDemoActor
  ): Promise<ApiResponse<ClassPerwalianReport>> => {
    if (!dosenWaliId.trim()) {
      throw new Error('Dosen wali wajib dipilih.');
    }
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['KAPRODI']);
      const current = localReports().find((r) => r.id === id);
      if (!current) throw new Error('Laporan tidak ditemukan.');
      if (current.status === 'TERVERIFIKASI') {
        throw new Error('Laporan sudah terverifikasi, Dosen Wali yang memverifikasinya tidak dapat diganti.');
      }
      const list = storageSync.update<ClassPerwalianReport>(
        STORAGE_KEYS.PERWALIAN_REPORTS,
        id,
        { dosen_wali_id: dosenWaliId, dosen_wali_nama: dosenWaliNama, updated_at: new Date().toISOString() },
        mockClassPerwalianReports
      );
      return localResponse(list.find((r) => r.id === id) as ClassPerwalianReport, 'Mode demo: dosen wali ditetapkan lokal');
    }
    return apiRequest<ClassPerwalianReport>(API_ENDPOINTS.PERWALIAN.CLASS_ASSIGN_ADVISOR(id), {
      method: 'PATCH',
      body: { dosen_wali_id: dosenWaliId, dosen_wali_nama: dosenWaliNama },
    });
  },

  getAdvisorSessions: async (
    params?: { kelas?: string; status?: string },
    actor?: PerwalianDemoActor
  ): Promise<ApiResponse<DosenWaliSessionReport[]>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['DOSEN_WALI', 'KAPRODI']);
      let list = localSessions().filter(
        (s) => (!params?.kelas || s.kelas === params.kelas) && (!params?.status || s.status === params.status)
      );
      if (actor?.role === 'DOSEN_WALI') {
        list = list.filter((s) => Boolean(s.dosen_wali_id) && Boolean(actor.userId) && s.dosen_wali_id === actor.userId);
      }
      return localResponse(list);
    }
    const res = await apiRequest<DosenWaliSessionReport[]>(API_ENDPOINTS.PERWALIAN.SESSION_LIST, { params });
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  /** Kelas binaan Dosen Wali yang login, dengan aturan yang sama seperti saat sesi disimpan. */
  getKelasBinaan: async (actor?: PerwalianDemoActor): Promise<ApiResponse<string[]>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['DOSEN_WALI']);
      return localResponse(localKelasBinaan(actor?.userId));
    }
    const res = await apiRequest<string[]>(API_ENDPOINTS.PERWALIAN.KELAS_BINAAN);
    return { ...res, data: Array.isArray(res.data) ? res.data : [] };
  },

  createAdvisorSession: async (
    data: Omit<DosenWaliSessionReport, 'id' | 'dosen_wali_id' | 'created_at'> & { dosen_wali_id?: string },
    actor?: PerwalianDemoActor
  ): Promise<ApiResponse<DosenWaliSessionReport>> => {
    if (isDemoMode()) {
      assertPerwalianRole(actor, ['DOSEN_WALI']);
      if (!localKelasBinaan(actor?.userId).some((k) => sameText(k, data.kelas))) {
        throw new Error(`Akses ditolak: kelas ${data.kelas} bukan kelas perwalian Anda.`);
      }
      const session: DosenWaliSessionReport = {
        ...data,
        id: `ses-${Date.now()}`,
        dosen_wali_id: actor?.userId || '',
        created_at: new Date().toISOString(),
      };
      storageSync.prepend(STORAGE_KEYS.PERWALIAN_SESSIONS, session, mockDosenWaliSessions);
      return localResponse(session, 'Mode demo: notulen disimpan lokal');
    }
    return apiRequest<DosenWaliSessionReport>(API_ENDPOINTS.PERWALIAN.SESSION_CREATE, { method: 'POST', body: data });
  },

  getRecap: async (actor?: PerwalianDemoActor): Promise<ApiResponse<PerwalianRecapData>> => {
    if (!isDemoMode()) {
      return apiRequest<PerwalianRecapData>(API_ENDPOINTS.PERWALIAN.RECAP);
    }
    assertPerwalianRole(actor, ['KAPRODI']);
    const reports = localReports();
    const sessions = localSessions();
    const freq = new Map<string, number>();
    reports.forEach((r) => {
      [r.kendala_akademik, r.kendala_non_akademik].forEach((raw) => {
        const text = (raw || '').trim();
        if (text) freq.set(text, (freq.get(text) || 0) + 1);
      });
    });
    const isuBerulang = Array.from(freq.entries())
      .filter(([, count]) => count > 1)
      .map(([text]) => text);
    return localResponse({
      total_laporan_kelas: reports.length,
      terverifikasi: reports.filter((r) => r.status === 'TERVERIFIKASI').length,
      menunggu_verifikasi: reports.filter((r) => r.status === 'TERKIRIM').length,
      perlu_revisi: reports.filter((r) => r.status === 'REVISI').length,
      belum_mengisi: reports.filter((r) => r.status === 'BELUM' || r.status === 'DRAF').length,
      total_sesi_bimbingan: sessions.length,
      sesi_selesai: sessions.filter((s) => s.status === 'SELESAI').length,
      isu_berulang: isuBerulang,
    });
  },
};
