import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import { mockCourseEvaluations } from '@/lib/mock-data';
import type { ApiResponse, EvaluationRecap } from '@/lib/types/api';
import type { CourseEvaluation, CourseImprovementPlan } from '@/lib/types';

export interface StudentFeedbackSummary {
  course_class_id: string;
  /** false = belum ada hasil kuesioner kepuasan mahasiswa untuk kelas ini. */
  tersedia?: boolean;
  jumlah_responden: number;
  rata_rata_nilai: number;
  skor_rata_rata?: number;
  ringkasan_komentar?: string;
  skor_per_aspek?: Record<string, number>;
}

export const evaluationService = {
  getEvaluations: async (params?: Record<string, unknown>): Promise<ApiResponse<CourseEvaluation[]>> => {
    try {
      const res = await apiRequest<CourseEvaluation[]>(API_ENDPOINTS.EVALUATIONS.LIST, { params });
      if (Array.isArray(res.data)) {
        if (res.data.length > 0) {
          storageSync.set(STORAGE_KEYS.EVALUATIONS, res.data);
        }
        return res;
      }
    } catch {
      // Fallback
    }
    const local = storageSync.get<CourseEvaluation[]>(STORAGE_KEYS.EVALUATIONS, mockCourseEvaluations);
    return { success: true, message: 'OK', data: local };
  },

  getEvaluationByClass: async (classId: string): Promise<ApiResponse<CourseEvaluation>> => {
    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.BY_CLASS(classId));
      if (res.data) return res;
    } catch {
      // Fallback ke daftar lokal atau inisialisasi kosong untuk kelas baru
    }
    const list = storageSync.get<CourseEvaluation[]>(STORAGE_KEYS.EVALUATIONS, mockCourseEvaluations);
    const found = list.find((e) => e.course_class_id === classId || e.id === classId);
    if (found) {
      return { success: true, message: 'OK', data: found };
    }
    return {
      success: true,
      message: 'OK',
      data: {
        id: `eval-${classId}`,
        course_class_id: classId,
        diisi_oleh: 'a0000000-0000-0000-0000-000000000004',
        status: 'DRAF',
        kesesuaian_rps: 'SESUAI',
        penjelasan_kesesuaian: '',
        kendala: '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        grades: [
          { id: 'g-a', evaluation_id: `eval-${classId}`, nilai_huruf: 'A', jumlah_mahasiswa: 10 },
          { id: 'g-ab', evaluation_id: `eval-${classId}`, nilai_huruf: 'AB', jumlah_mahasiswa: 8 },
          { id: 'g-b', evaluation_id: `eval-${classId}`, nilai_huruf: 'B', jumlah_mahasiswa: 9 },
          { id: 'g-bc', evaluation_id: `eval-${classId}`, nilai_huruf: 'BC', jumlah_mahasiswa: 4 },
          { id: 'g-c', evaluation_id: `eval-${classId}`, nilai_huruf: 'C', jumlah_mahasiswa: 3 },
          { id: 'g-d', evaluation_id: `eval-${classId}`, nilai_huruf: 'D', jumlah_mahasiswa: 1 },
          { id: 'g-e', evaluation_id: `eval-${classId}`, nilai_huruf: 'E', jumlah_mahasiswa: 0 },
        ],
        cpmk_list: [],
        improvement_plans: [],
      },
    };
  },

  getEvaluationById: async (id: string): Promise<ApiResponse<CourseEvaluation>> => {
    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.DETAIL(id));
      if (res.data) return res;
    } catch {
      // Coba sebagai classId
    }
    return evaluationService.getEvaluationByClass(id);
  },

  saveEvaluation: async (data: Partial<CourseEvaluation>): Promise<ApiResponse<CourseEvaluation>> => {
    const payload: CourseEvaluation = {
      id: data.id || `eval-${Date.now()}`,
      course_class_id: data.course_class_id || 'class-si201-a',
      diisi_oleh: data.diisi_oleh || 'a0000000-0000-0000-0000-000000000004',
      status: data.status || 'DRAF',
      kesesuaian_rps: data.kesesuaian_rps || 'SESUAI',
      penjelasan_kesesuaian: data.penjelasan_kesesuaian || '',
      kendala: data.kendala || '',
      created_at: data.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      grades: data.grades || [],
      cpmk_list: data.cpmk_list || [],
      improvement_plans: data.improvement_plans || [],
      ...data,
    };

    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.SAVE, {
        method: 'POST',
        body: payload,
      });
      if (res.data) {
        storageSync.prepend(STORAGE_KEYS.EVALUATIONS, res.data, mockCourseEvaluations);
        return res;
      }
    } catch {
      // Simpan ke storage lokal bila backend offline
    }
    storageSync.prepend(STORAGE_KEYS.EVALUATIONS, payload, mockCourseEvaluations);
    return { success: true, message: 'Evaluasi perkuliahan disimpan', data: payload };
  },

  submitEvaluation: async (classId: string): Promise<ApiResponse<CourseEvaluation>> => {
    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.SUBMIT(classId), {
        method: 'POST',
      });
      if (res.data) return res;
    } catch {
      // Fallback
    }
    storageSync.update(STORAGE_KEYS.EVALUATIONS, classId, { status: 'TERKIRIM' }, mockCourseEvaluations);
    const list = storageSync.get<CourseEvaluation[]>(STORAGE_KEYS.EVALUATIONS, mockCourseEvaluations);
    const updated = list.find((e) => e.course_class_id === classId);
    if (!updated) throw new Error('Evaluasi kelas tidak ditemukan');
    return { success: true, message: 'Evaluasi berhasil disubmit', data: updated };
  },

  reviewEvaluation: async (id: string, catatanGkm: string): Promise<ApiResponse<CourseEvaluation>> => {
    return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.REVIEW(id), {
      method: 'POST',
      body: { catatan_gkm: catatanGkm },
    });
  },

  getStudentFeedback: async (id: string): Promise<ApiResponse<StudentFeedbackSummary>> => {
    try {
      const res = await apiRequest<StudentFeedbackSummary>(API_ENDPOINTS.EVALUATIONS.STUDENT_FEEDBACK(id));
      if (res.data) {
        const data = res.data;
        const tersedia = data.tersedia ?? (data.jumlah_responden || 0) > 0;
        return { ...res, data: { ...data, tersedia } };
      }
    } catch {
      // Gagal mengambil data → tampilkan "belum tersedia", jangan mengarang angka.
    }
    return {
      success: true,
      message: 'Hasil kuesioner kepuasan mahasiswa belum tersedia',
      data: { course_class_id: id, tersedia: false, jumlah_responden: 0, rata_rata_nilai: 0 },
    };
  },

  getImprovementPlansByCourse: async (courseId: string): Promise<ApiResponse<CourseImprovementPlan[]>> => {
    try {
      const res = await apiRequest<CourseImprovementPlan[]>(API_ENDPOINTS.EVALUATIONS.COURSE_PLANS(courseId));
      if (Array.isArray(res.data)) return res;
    } catch {
      // Fallback
    }
    return { success: true, message: 'OK', data: [] };
  },

  updateImprovementPlan: async (
    planId: string,
    data: { status: string; catatan_penerapan?: string }
  ): Promise<ApiResponse<CourseImprovementPlan>> => {
    return apiRequest<CourseImprovementPlan>(API_ENDPOINTS.EVALUATIONS.UPDATE_PLAN(planId), {
      method: 'PATCH',
      body: data,
    });
  },

  getRecap: async (): Promise<ApiResponse<EvaluationRecap>> => {
    try {
      const res = await apiRequest<EvaluationRecap>(API_ENDPOINTS.EVALUATIONS.RECAP);
      if (res.data) {
        const d = res.data;
        return {
          ...res,
          data: {
            ...d,
            total_evaluasi: d.total_evaluasi ?? d.total_kelas ?? 0,
            selesai: d.selesai ?? d.sudah_mengisi ?? 0,
            draf: d.draf ?? d.belum_mengisi ?? 0,
            rata_rata_cpmk: d.rata_rata_cpmk ?? 0,
          },
        };
      }
    } catch {
      // Fallback
    }
    return {
      success: true,
      message: 'OK',
      data: {
        total_evaluasi: 6,
        total_kelas: 6,
        sudah_mengisi: 4,
        belum_mengisi: 2,
        selesai: 4,
        draf: 2,
        rata_rata_cpmk: 81.4,
        rata_rata_kelulusan: 91.2,
        rata_rata_kepuasan: 4.42,
        persentase_submitted: 66.7,
      },
    };
  },
};

export default evaluationService;
