import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import {
  mockPeriods,
  mockCourses,
  mockCourseEvaluations,
  mockPartners,
} from '@/lib/mock-data';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { FALLBACK_ELIGIBLE_LECTURERS, type EligibleLecturerOption } from '@/lib/publication-verifiers';
import type { ApiResponse } from '@/lib/types/api';
import type { AcademicPeriod, Course, CourseClass, Partner } from '@/lib/types';

const fallbackCourseClasses: CourseClass[] = mockCourseEvaluations
  .map((ev) => ev.course_class)
  .filter((cc): cc is CourseClass => Boolean(cc));

function mergeUniqueById<T extends { id: string }>(primary: T[], custom: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of primary) map.set(item.id, item);
  for (const item of custom) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

export const referenceService = {
  getAcademicPeriods: async (): Promise<ApiResponse<AcademicPeriod[]>> => {
    const custom = storageSync.get<AcademicPeriod[]>(STORAGE_KEYS.REF_PERIODS, []);
    try {
      const res = await apiRequest<AcademicPeriod[]>(API_ENDPOINTS.REF.ACADEMIC_PERIODS);
      if (Array.isArray(res.data) && res.data.length > 0) {
        const normalized = res.data.map((p) => ({
          ...p,
          tahun_ajaran: p.tahun_ajaran || p.tahun_akademik || '2024/2025',
          is_aktif: p.is_aktif ?? (p as unknown as { is_active?: boolean }).is_active ?? false,
        }));
        return { ...res, data: mergeUniqueById(custom, normalized) };
      }
    } catch {
      // Fallback referensi periode akademik
    }
    return { success: true, message: 'OK', data: mergeUniqueById(custom, mockPeriods) };
  },

  createAcademicPeriod: async (input: {
    tahun_ajaran: string;
    semester: 'GANJIL' | 'GENAP';
    is_aktif?: boolean;
  }): Promise<ApiResponse<AcademicPeriod>> => {
    const tahun = input.tahun_ajaran.trim();
    const sem: 'GANJIL' | 'GENAP' = input.semester === 'GENAP' ? 'GENAP' : 'GANJIL';
    let created: AcademicPeriod = {
      id: `period-${tahun.replace(/\//g, '-')}-${sem.toLowerCase()}-${Date.now().toString(36)}`,
      tahun_ajaran: tahun,
      tahun_akademik: tahun,
      semester: sem,
      tanggal_mulai: new Date().toISOString().split('T')[0],
      tanggal_selesai: new Date(Date.now() + 150 * 86400000).toISOString().split('T')[0],
      is_aktif: Boolean(input.is_aktif),
    };
    try {
      const res = await apiRequest<AcademicPeriod & { is_active?: boolean }>(API_ENDPOINTS.REF.ACADEMIC_PERIODS, {
        method: 'POST',
        body: {
          tahun_akademik: tahun,
          semester: sem,
          is_active: Boolean(input.is_aktif),
        },
      });
      if (res.data?.id) {
        created = {
          ...created,
          ...res.data,
          tahun_ajaran: res.data.tahun_ajaran || res.data.tahun_akademik || tahun,
          is_aktif: res.data.is_aktif ?? res.data.is_active ?? Boolean(input.is_aktif),
        };
      }
    } catch {
      // Simpan secara lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.REF_PERIODS, created, []);
    return { success: true, message: 'Periode akademik ditambahkan', data: created };
  },

  getCourses: async (): Promise<ApiResponse<Course[]>> => {
    const custom = storageSync.get<Course[]>(STORAGE_KEYS.REF_COURSES, []);
    try {
      const res = await apiRequest<Course[]>(API_ENDPOINTS.REF.COURSES);
      if (Array.isArray(res.data) && res.data.length > 0) {
        return { ...res, data: mergeUniqueById(res.data, custom) };
      }
    } catch {
      // Fallback referensi mata kuliah
    }
    return { success: true, message: 'OK', data: mergeUniqueById(mockCourses, custom) };
  },

  createCourse: async (input: {
    kode_mk: string;
    nama_mk: string;
    sks: number;
  }): Promise<ApiResponse<Course>> => {
    const kode = input.kode_mk.trim().toUpperCase();
    const nama = input.nama_mk.trim();
    const sks = Number(input.sks) > 0 ? Number(input.sks) : 3;
    let created: Course = {
      id: `course-${kode.toLowerCase()}-${Date.now().toString(36)}`,
      kode_mk: kode,
      nama_mk: nama,
      sks,
      is_active: true,
    };
    try {
      const res = await apiRequest<Course>(API_ENDPOINTS.REF.COURSES, {
        method: 'POST',
        body: { kode_mk: kode, nama_mk: nama, sks },
      });
      if (res.data?.id) {
        created = { ...created, ...res.data };
      }
    } catch {
      // Simpan secara lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.REF_COURSES, created, []);
    return { success: true, message: 'Mata kuliah baru ditambahkan', data: created };
  },

  getCourseClasses: async (courseId?: string): Promise<ApiResponse<CourseClass[]>> => {
    const custom = storageSync.get<CourseClass[]>(STORAGE_KEYS.REF_CLASSES, []);
    let baseList = fallbackCourseClasses;
    try {
      const res = await apiRequest<CourseClass[]>(API_ENDPOINTS.REF.COURSE_CLASSES, {
        params: courseId ? { course_id: courseId } : undefined,
      });
      if (Array.isArray(res.data) && res.data.length > 0) {
        baseList = res.data;
      }
    } catch {
      // Fallback referensi kelas perkuliahan
    }
    const merged = mergeUniqueById(baseList, custom);
    const filtered = courseId ? merged.filter((c) => c.course_id === courseId) : merged;
    return { success: true, message: 'OK', data: filtered };
  },

  createCourseClass: async (input: {
    course_id: string;
    academic_period_id: string;
    kode_kelas: string;
    dosen_pengampu_id: string;
    dosen_nama?: string;
    jumlah_mahasiswa: number;
  }): Promise<ApiResponse<CourseClass>> => {
    const kode = (input.kode_kelas || 'A').trim().toUpperCase();
    const peserta = Number(input.jumlah_mahasiswa) > 0 ? Number(input.jumlah_mahasiswa) : 30;
    let created: CourseClass = {
      id: `class-${input.course_id}-${kode.toLowerCase()}-${Date.now().toString(36)}`,
      course_id: input.course_id,
      academic_period_id: input.academic_period_id,
      kode_kelas: kode,
      dosen_pengampu_id: input.dosen_pengampu_id,
      jumlah_mahasiswa: peserta,
      dosen_pengampu: input.dosen_nama
        ? {
            id: input.dosen_pengampu_id,
            nama_lengkap: input.dosen_nama,
            email: '',
            tipe_pengguna: 'DOSEN',
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }
        : undefined,
    };
    try {
      const res = await apiRequest<CourseClass>(API_ENDPOINTS.REF.COURSE_CLASSES, {
        method: 'POST',
        body: {
          course_id: input.course_id,
          academic_period_id: input.academic_period_id,
          kode_kelas: kode,
          dosen_pengampu_id: input.dosen_pengampu_id,
          jumlah_mahasiswa: peserta,
        },
      });
      if (res.data?.id) {
        created = { ...created, ...res.data, dosen_pengampu: created.dosen_pengampu };
      }
    } catch {
      // Simpan secara lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.REF_CLASSES, created, []);
    return { success: true, message: 'Kelas perkuliahan ditambahkan', data: created };
  },

  getPartners: async (): Promise<ApiResponse<Partner[]>> => {
    const custom = storageSync.get<Partner[]>(STORAGE_KEYS.REF_PARTNERS, []);
    try {
      const res = await apiRequest<Array<Partner & { nama_instansi?: string; no_telepon?: string }>>(
        API_ENDPOINTS.REF.PARTNERS
      );
      if (Array.isArray(res.data) && res.data.length > 0) {
        const normalized: Partner[] = res.data.map((p) => ({
          ...p,
          nama_mitra: p.nama_mitra || p.nama_instansi || 'Mitra Industri',
          nama_kontak: p.nama_kontak || 'Pembimbing Mitra',
          telepon_kontak: p.telepon_kontak || p.no_telepon,
          is_active: true,
        }));
        return { ...res, data: mergeUniqueById(normalized, custom) };
      }
    } catch {
      // Fallback referensi mitra
    }
    return { success: true, message: 'OK', data: mergeUniqueById(mockPartners, custom) };
  },

  createPartner: async (input: {
    nama_mitra: string;
    nama_kontak?: string;
    email_kontak?: string;
    telepon_kontak?: string;
    alamat?: string;
  }): Promise<ApiResponse<Partner>> => {
    let created: Partner = {
      id: `partner-${Date.now().toString(36)}`,
      nama_mitra: input.nama_mitra.trim(),
      nama_kontak: input.nama_kontak?.trim() || 'Pembimbing Mitra',
      email_kontak: input.email_kontak?.trim(),
      telepon_kontak: input.telepon_kontak?.trim(),
      alamat: input.alamat?.trim(),
      is_active: true,
    };
    try {
      const res = await apiRequest<{ id: string; nama_instansi?: string }>(API_ENDPOINTS.REF.PARTNERS, {
        method: 'POST',
        body: {
          nama_instansi: created.nama_mitra,
          nama_kontak: created.nama_kontak,
          email_kontak: created.email_kontak,
          no_telepon: created.telepon_kontak,
          alamat: created.alamat,
        },
      });
      if (res.data?.id) {
        created = { ...created, id: res.data.id };
      }
    } catch {
      // Simpan secara lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.REF_PARTNERS, created, []);
    return { success: true, message: 'Mitra ditambahkan', data: created };
  },

  getLecturers: async (): Promise<ApiResponse<EligibleLecturerOption[]>> => {
    const custom = storageSync.get<EligibleLecturerOption[]>(STORAGE_KEYS.REF_LECTURERS, []);
    try {
      const res = await apiRequest<Array<{ id: string; nama?: string; nama_lengkap?: string }>>(
        API_ENDPOINTS.REF.LECTURERS
      );
      if (Array.isArray(res.data) && res.data.length > 0) {
        const normalized: EligibleLecturerOption[] = res.data.map((d) => ({
          id: d.id,
          nama: d.nama_lengkap || d.nama || 'Dosen Prodi',
          nama_lengkap: d.nama_lengkap || d.nama || 'Dosen Prodi',
        }));
        return { ...res, data: mergeUniqueById(normalized, custom) };
      }
    } catch {
      // Fallback daftar dosen aktif
    }
    return { success: true, message: 'OK', data: mergeUniqueById(FALLBACK_ELIGIBLE_LECTURERS, custom) };
  },

  createLecturer: async (input: {
    nama_lengkap: string;
  }): Promise<ApiResponse<EligibleLecturerOption>> => {
    const nama = input.nama_lengkap.trim();
    let created: EligibleLecturerOption = {
      id: `lec-${Date.now().toString(36)}`,
      nama,
      nama_lengkap: nama,
    };
    try {
      const res = await apiRequest<{ id: string; nama_lengkap?: string }>(API_ENDPOINTS.REF.LECTURERS, {
        method: 'POST',
        body: { nama_lengkap: nama },
      });
      if (res.data?.id) {
        created = {
          id: res.data.id,
          nama: res.data.nama_lengkap || nama,
          nama_lengkap: res.data.nama_lengkap || nama,
        };
      }
    } catch {
      // Simpan secara lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.REF_LECTURERS, created, []);
    return { success: true, message: 'Dosen ditambahkan', data: created };
  },
};

export default referenceService;
