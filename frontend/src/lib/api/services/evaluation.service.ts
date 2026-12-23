import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { failedRead, isUuid } from './service-helpers';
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

const GRADE_LETTERS = ['A', 'AB', 'B', 'BC', 'C', 'D', 'E'] as const;

/** Formulir kosong untuk kelas yang belum punya evaluasi di database (belum disimpan). */
function blankEvaluation(classId: string): CourseEvaluation {
  const now = new Date().toISOString();
  return {
    id: '',
    course_class_id: classId,
    diisi_oleh: '',
    status: 'DRAF',
    kesesuaian_rps: 'SESUAI',
    penjelasan_kesesuaian: '',
    kendala: '',
    created_at: now,
    updated_at: now,
    grades: GRADE_LETTERS.map((huruf) => ({ id: `g-${huruf.toLowerCase()}`, evaluation_id: '', nilai_huruf: huruf, jumlah_mahasiswa: 0 })),
    cpmk_list: [],
    improvement_plans: [],
  };
}

type RawPlan = CourseImprovementPlan & { target_komponen_rps?: string };

/** Backend menyimpan kategori rencana sebagai `target_komponen_rps`. */
export function normalizePlan(plan: CourseImprovementPlan): CourseImprovementPlan {
  const raw = plan as RawPlan;
  return { ...plan, kategori: plan.kategori || (raw.target_komponen_rps as CourseImprovementPlan['kategori']) || 'CPMK_RPS' };
}

const withPlans = (ev: CourseEvaluation): CourseEvaluation => ({
  ...ev,
  improvement_plans: ev.improvement_plans?.map(normalizePlan),
});

const EMPTY_RECAP: EvaluationRecap = { total_evaluasi: 0, selesai: 0, draf: 0, rata_rata_cpmk: 0 };

export const evaluationService = {
  getEvaluations: async (params?: Record<string, unknown>): Promise<ApiResponse<CourseEvaluation[]>> => {
    try {
      const res = await apiRequest<CourseEvaluation[]>(API_ENDPOINTS.EVALUATIONS.LIST, { params });
      return { ...res, data: Array.isArray(res.data) ? res.data : [] };
    } catch (err) {
      return failedRead(err, [] as CourseEvaluation[]);
    }
  },

  getEvaluationByClass: async (classId: string): Promise<ApiResponse<CourseEvaluation>> => {
    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.BY_CLASS(classId));
      if (res.data) return { ...res, data: withPlans(res.data) };
    } catch (err) {
      // 404 = kelas belum punya evaluasi: tampilkan formulir kosong. Galat lain dilaporkan apa adanya.
      if (!(err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 404)) {
        return failedRead(err, blankEvaluation(classId));
      }
    }
    return { success: true, message: 'Evaluasi kelas ini belum diisi', data: blankEvaluation(classId) };
  },

  getEvaluationById: async (id: string): Promise<ApiResponse<CourseEvaluation>> => {
    if (!isUuid(id)) return evaluationService.getEvaluationByClass(id);
    try {
      const res = await apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.DETAIL(id));
      if (res.data) return { ...res, data: withPlans(res.data) };
    } catch {
      // ID bisa berupa ID kelas: coba jalur per kelas.
    }
    return evaluationService.getEvaluationByClass(id);
  },

  /** Menyimpan ke backend. Galat dilempar ke halaman agar pengguna tahu data belum tersimpan. */
  saveEvaluation: async (data: Partial<CourseEvaluation>): Promise<ApiResponse<CourseEvaluation>> => {
    if (!data.course_class_id) throw new Error('Kelas evaluasi belum dipilih');
    // ID dan pengisi ditentukan database/sesi login; jangan kirim ID buatan browser.
    const { id, diisi_oleh: _diisiOleh, ...rest } = data;
    const payload: Partial<CourseEvaluation> = { status: 'DRAF', kesesuaian_rps: 'SESUAI', ...rest };
    if (id && isUuid(id)) {
      payload.id = id;
      return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.DETAIL(id), {
        method: 'PUT',
        body: payload,
      });
    }
    return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.SAVE, { method: 'POST', body: payload });
  },

  updateEvaluation: async (
    id: string,
    data: Partial<CourseEvaluation>
  ): Promise<ApiResponse<CourseEvaluation>> => {
    if (!data.course_class_id && !id) throw new Error('Identitas evaluasi belum dipilih');
    const { diisi_oleh: _diisiOleh, ...rest } = data;
    if (id && isUuid(id)) {
      return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.DETAIL(id), {
        method: 'PUT',
        body: { ...rest, id },
      });
    }
    return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.SAVE, {
      method: 'POST',
      body: rest,
    });
  },

  submitEvaluation: async (classId: string): Promise<ApiResponse<CourseEvaluation>> => {
    return apiRequest<CourseEvaluation>(API_ENDPOINTS.EVALUATIONS.SUBMIT(classId), { method: 'POST' });
  },

  deleteEvaluation: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.EVALUATIONS.DELETE(id), { method: 'DELETE' });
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
      return { ...res, data: Array.isArray(res.data) ? res.data.map(normalizePlan) : [] };
    } catch (err) {
      return failedRead(err, [] as CourseImprovementPlan[]);
    }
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
      const d = res.data;
      if (!d) return { ...res, data: EMPTY_RECAP };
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
    } catch (err) {
      return failedRead(err, EMPTY_RECAP);
    }
  },
};

export default evaluationService;
