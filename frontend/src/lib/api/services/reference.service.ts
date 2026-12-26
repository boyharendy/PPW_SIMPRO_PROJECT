import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { readList } from './service-helpers';
import { parseNewPeriod } from '@/lib/academic-period';
import type { EligibleLecturerOption } from '@/lib/publication-verifiers';
import type { ApiResponse } from '@/lib/types/api';
import type { AcademicPeriod, Course, CourseClass, Partner } from '@/lib/types';

// Data referensi hanya berasal dari backend (Supabase). Data baru dikirim ke backend;
// bila gagal, galat diteruskan ke halaman sehingga pengguna tahu data belum tersimpan.

type RawPeriod = AcademicPeriod & { is_active?: boolean };
type RawPartner = Partner & { nama_instansi?: string; no_telepon?: string };
type RawLecturer = { id: string; nama?: string; nama_lengkap?: string };

/** Orang yang bisa menjadi penanggung jawab: dosen, Admin Prodi, GKM, atau Kaprodi. */
export interface StaffOption {
  id: string;
  nama_lengkap: string;
  peran: string;
}

const normalizePeriod = (p: RawPeriod): AcademicPeriod => ({
  ...p,
  tahun_ajaran: p.tahun_ajaran || p.tahun_akademik || '',
  is_aktif: p.is_aktif ?? p.is_active ?? false,
});

const normalizePartner = (p: RawPartner): Partner => ({
  ...p,
  nama_mitra: p.nama_mitra || p.nama_instansi || 'Mitra',
  nama_kontak: p.nama_kontak || '',
  telepon_kontak: p.telepon_kontak || p.no_telepon,
  is_active: p.is_active ?? true,
});

const normalizeLecturer = (d: RawLecturer): EligibleLecturerOption => ({
  id: d.id,
  nama: d.nama_lengkap || d.nama || 'Dosen Prodi',
  nama_lengkap: d.nama_lengkap || d.nama || 'Dosen Prodi',
});

export const referenceService = {
  getAcademicPeriods: async (): Promise<ApiResponse<AcademicPeriod[]>> => {
    const res = await readList(() => apiRequest<RawPeriod[]>(API_ENDPOINTS.REF.ACADEMIC_PERIODS));
    return { ...res, data: res.data.map(normalizePeriod) };
  },

  createAcademicPeriod: async (input: {
    tahun_ajaran: string;
    semester: 'GANJIL' | 'GENAP';
    is_aktif?: boolean;
    tanggal_mulai?: string;
    tanggal_selesai?: string;
  }): Promise<ApiResponse<AcademicPeriod>> => {
    const tahun = input.tahun_ajaran.trim();
    const semester: 'GANJIL' | 'GENAP' = input.semester === 'GENAP' ? 'GENAP' : 'GANJIL';
    const res = await apiRequest<RawPeriod>(API_ENDPOINTS.REF.ACADEMIC_PERIODS, {
      method: 'POST',
      body: {
        tahun_akademik: tahun,
        semester,
        is_active: Boolean(input.is_aktif),
        tanggal_mulai: input.tanggal_mulai || undefined,
        tanggal_selesai: input.tanggal_selesai || undefined,
      },
    });
    return { ...res, data: normalizePeriod({ ...res.data, tahun_akademik: res.data?.tahun_akademik || tahun, semester }) };
  },

  /** Periode tahun ini/depan yang belum tersimpan dibuat saat dipakai; selain itu ID-nya langsung dikembalikan. */
  ensurePeriod: async (value: string): Promise<string> => {
    const missing = parseNewPeriod(value);
    if (!missing) return value;
    const res = await referenceService.createAcademicPeriod({ tahun_ajaran: missing.year, semester: missing.semester });
    return res.data.id;
  },

  getCourses: async (): Promise<ApiResponse<Course[]>> => {
    return readList(() => apiRequest<Course[]>(API_ENDPOINTS.REF.COURSES));
  },

  createCourse: async (input: { kode_mk: string; nama_mk: string; sks: number }): Promise<ApiResponse<Course>> => {
    const sks = Number(input.sks) > 0 ? Number(input.sks) : 3;
    return apiRequest<Course>(API_ENDPOINTS.REF.COURSES, {
      method: 'POST',
      body: { kode_mk: input.kode_mk.trim().toUpperCase(), nama_mk: input.nama_mk.trim(), sks },
    });
  },

  getCourseClasses: async (courseId?: string): Promise<ApiResponse<CourseClass[]>> => {
    const res = await readList(() =>
      apiRequest<CourseClass[]>(API_ENDPOINTS.REF.COURSE_CLASSES, {
        params: courseId ? { course_id: courseId } : undefined,
      })
    );
    return courseId ? { ...res, data: res.data.filter((c) => c.course_id === courseId) } : res;
  },

  createCourseClass: async (input: {
    course_id: string;
    academic_period_id: string;
    kode_kelas: string;
    dosen_pengampu_id: string;
    dosen_nama?: string;
    jumlah_mahasiswa: number;
  }): Promise<ApiResponse<CourseClass>> => {
    const res = await apiRequest<CourseClass>(API_ENDPOINTS.REF.COURSE_CLASSES, {
      method: 'POST',
      body: {
        course_id: input.course_id,
        academic_period_id: input.academic_period_id,
        kode_kelas: (input.kode_kelas || 'A').trim().toUpperCase(),
        dosen_pengampu_id: input.dosen_pengampu_id,
        jumlah_mahasiswa: Number(input.jumlah_mahasiswa) > 0 ? Number(input.jumlah_mahasiswa) : 30,
      },
    });
    if (res.data && !res.data.dosen_pengampu && input.dosen_nama) {
      const now = new Date().toISOString();
      res.data.dosen_pengampu = {
        id: input.dosen_pengampu_id,
        nama_lengkap: input.dosen_nama,
        email: '',
        tipe_pengguna: 'DOSEN',
        is_active: true,
        created_at: now,
        updated_at: now,
      };
    }
    return res;
  },

  deleteCourseClass: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.REF.DELETE_COURSE_CLASS(id), { method: 'DELETE' });
  },

  getPartners: async (): Promise<ApiResponse<Partner[]>> => {
    const res = await readList(() => apiRequest<RawPartner[]>(API_ENDPOINTS.REF.PARTNERS));
    return { ...res, data: res.data.map(normalizePartner) };
  },

  createPartner: async (input: {
    nama_mitra: string;
    nama_kontak?: string;
    email_kontak?: string;
    telepon_kontak?: string;
    alamat?: string;
  }): Promise<ApiResponse<Partner>> => {
    const body = {
      nama_instansi: input.nama_mitra.trim(),
      nama_kontak: input.nama_kontak?.trim() || undefined,
      email_kontak: input.email_kontak?.trim() || undefined,
      no_telepon: input.telepon_kontak?.trim() || undefined,
      alamat: input.alamat?.trim() || undefined,
    };
    const res = await apiRequest<RawPartner>(API_ENDPOINTS.REF.PARTNERS, { method: 'POST', body });
    return {
      ...res,
      data: normalizePartner({
        email_kontak: body.email_kontak,
        telepon_kontak: body.no_telepon,
        alamat: body.alamat,
        ...res.data,
        nama_mitra: res.data?.nama_mitra || body.nama_instansi,
        nama_kontak: res.data?.nama_kontak || body.nama_kontak || '',
        is_active: res.data?.is_active ?? true,
      }),
    };
  },

  getLecturers: async (): Promise<ApiResponse<EligibleLecturerOption[]>> => {
    const res = await readList(() => apiRequest<RawLecturer[]>(API_ENDPOINTS.REF.LECTURERS));
    return { ...res, data: res.data.map(normalizeLecturer) };
  },

  getStaff: async (): Promise<ApiResponse<StaffOption[]>> => {
    return readList(() => apiRequest<StaffOption[]>(API_ENDPOINTS.REF.STAFF));
  },

  createLecturer: async (input: { nama_lengkap: string }): Promise<ApiResponse<EligibleLecturerOption>> => {
    const nama = input.nama_lengkap.trim();
    const res = await apiRequest<RawLecturer>(API_ENDPOINTS.REF.LECTURERS, { method: 'POST', body: { nama_lengkap: nama } });
    return { ...res, data: normalizeLecturer({ nama_lengkap: nama, ...res.data }) };
  },
};

export default referenceService;
