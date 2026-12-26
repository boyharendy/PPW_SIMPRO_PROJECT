import { ApiError, apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { rpsDocumentKind } from '@/lib/rps-document';
import { normalizePlan } from './evaluation.service';
import { failedRead } from './service-helpers';
import type { ApiResponse, RpsRecap } from '@/lib/types/api';
import type {
  RpsSubmission,
  RpsReview,
  RpsReviewItem,
  RpsReviewComponent,
  RpsItemResult,
  RpsVersion,
  CourseImprovementPlan,
  Course,
} from '@/lib/types';

export interface EnrichedRpsSubmission extends RpsSubmission {
  course_name?: string;
  tahun_akademik?: string;
  dosen_penyusun_id?: string;
  dosen_pengampu_nama?: string;
  gkm_reviewer_id?: string;
  reviewer_ids?: string[];
  dokumen_url?: string;
  catatan_pengaju?: string;
  nomor_versi?: number;
  reviews?: RpsReview[];
  /** Nama reviewer terakhir dan pejabat pengesah, dilengkapi dari referensi dosen. */
  reviewer_nama?: string;
  disahkan_oleh_nama?: string;
}

interface RawRpsReviewItem {
  id?: string;
  review_id?: string;
  rps_review_id?: string;
  komponen: string;
  hasil?: string;
  catatan?: string;
}

interface RawRpsReview {
  id: string;
  version_id?: string;
  rps_submission_id?: string;
  reviewer_id: string;
  reviewer_name?: string;
  ditetapkan_oleh?: string;
  status?: string;
  tenggat_review?: string;
  rekomendasi?: string;
  catatan_umum?: string;
  komentar?: string;
  ditugaskan_at?: string;
  created_at?: string;
  selesai_at?: string;
  reviewer?: RpsReview['reviewer'];
  items?: RawRpsReviewItem[];
}

interface RawRpsVersion {
  id: string;
  submission_id?: string;
  rps_submission_id?: string;
  nomor_versi: number;
  catatan_perubahan?: string;
  catatan_revisi?: string;
  diunggah_oleh?: string;
  file_path?: string;
  dokumen_url?: string;
  file_name?: string;
  file_size?: number;
  created_at: string;
  reviews?: RawRpsReview[];
}

interface RawRpsSubmission {
  id: string;
  course_id: string;
  course_name?: string;
  academic_period_id: string;
  tahun_akademik?: string;
  semester?: string;
  dosen_pengampu_id?: string;
  dosen_penyusun_id?: string;
  dosen_pengampu_nama?: string;
  gkm_reviewer_id?: string;
  reviewer_ids?: string[];
  status: string;
  versi_terbaru?: number;
  nomor_versi?: number;
  dokumen_url?: string;
  catatan_pengaju?: string;
  diajukan_at?: string;
  disahkan_oleh?: string;
  disahkan_at?: string;
  catatan_pengesahan?: string;
  created_at: string;
  updated_at: string;
  course?: RpsSubmission['course'];
  academic_period?: RpsSubmission['academic_period'];
  dosen_pengampu?: RpsSubmission['dosen_pengampu'];
  versions?: RawRpsVersion[];
  reviews?: RawRpsReview[];
  improvement_plans?: CourseImprovementPlan[];
}

function normalizeStatus(status?: string): RpsSubmission['status'] {
  if (status === 'DRAFT' || status === 'DRAF') return 'DRAF';
  if (status === 'DIAJUKAN') return 'DIAJUKAN';
  if (status === 'DIREVIEW' || status === 'SEDANG_DIREVIEW' || status === 'DALAM_REVIEW') return 'DIREVIEW';
  if (status === 'PERLU_REVISI' || status === 'REVISI') return 'PERLU_REVISI';
  if (status === 'DISETUJUI' || status === 'DISETUJUI_GKM') return 'DISETUJUI';
  if (status === 'DISAHKAN' || status === 'DISAHKAN_KAPRODI') return 'DISAHKAN';
  return 'DRAF';
}

function normalizeReview(rev: RawRpsReview, fallbackVersionId: string): RpsReview {
  const status: RpsReview['status'] =
    rev.status === 'SELESAI' || rev.status === 'SELESAI_REVIEW'
      ? 'SELESAI'
      : rev.status === 'DIBATALKAN'
        ? 'DIBATALKAN'
        : 'DITUGASKAN';

  const rekomendasi: RpsReview['rekomendasi'] =
    rev.rekomendasi === 'DISETUJUI' || rev.rekomendasi === 'DISETUJUI_GKM'
      ? 'DISETUJUI'
      : rev.rekomendasi === 'PERLU_REVISI'
        ? 'PERLU_REVISI'
        : undefined;

  const items: RpsReviewItem[] = Array.isArray(rev.items)
    ? rev.items.map((it, idx) => ({
        id: it.id || `item-${rev.id}-${idx + 1}`,
        review_id: it.review_id || it.rps_review_id || rev.id,
        komponen: (it.komponen || 'KESELARASAN_CPL_CPMK') as RpsReviewComponent,
        hasil: (it.hasil === 'PERLU_PERBAIKAN' || it.hasil === 'TIDAK_SESUAI' || it.hasil === 'SESUAI' ? it.hasil : 'BELUM_DINILAI') as RpsItemResult,
        catatan: it.catatan,
      }))
    : [];

  return {
    id: rev.id,
    version_id: rev.version_id || fallbackVersionId,
    reviewer_id: rev.reviewer_id,
    ditetapkan_oleh: rev.ditetapkan_oleh || 'a0000000-0000-0000-0000-000000000002',
    status,
    tenggat_review: rev.tenggat_review || '',
    rekomendasi,
    catatan_umum: rev.catatan_umum || (rev.komentar === '-' ? '' : rev.komentar) || '',
    ditugaskan_at: rev.ditugaskan_at || rev.created_at || new Date().toISOString(),
    selesai_at: rev.selesai_at,
    reviewer: rev.reviewer || (rev.reviewer_name
      ? {
          id: rev.reviewer_id,
          nama_lengkap: rev.reviewer_name,
          email: '',
          tipe_pengguna: 'DOSEN',
          is_active: true,
          created_at: rev.created_at || new Date().toISOString(),
          updated_at: rev.created_at || new Date().toISOString(),
        }
      : undefined),
    items,
  };
}

/** Nama tampilan dokumen RPS per versi; tidak mengarang nama berkas yang tidak ada. */
function rpsDocumentLabel(url: string, versi: number): string {
  const kind = rpsDocumentKind(url);
  if (kind === 'attachment') return `Berkas RPS versi ${versi}`;
  if (kind === 'link') {
    try {
      return new URL(url).hostname;
    } catch {
      return 'Tautan dokumen';
    }
  }
  return 'Belum ada berkas';
}

function normalizeSubmission(raw: RawRpsSubmission): EnrichedRpsSubmission {
  const dosenId = raw.dosen_pengampu_id || raw.dosen_penyusun_id || 'a0000000-0000-0000-0000-000000000004';
  const latestVer = raw.versi_terbaru || raw.nomor_versi || 1;
  const defaultVersionId = raw.versions?.[0]?.id || `ver-${raw.id}-${latestVer}`;

  const topLevelReviews: RpsReview[] = Array.isArray(raw.reviews)
    ? raw.reviews.map((r) => normalizeReview(r, defaultVersionId))
    : [];

  const versions: RpsVersion[] =
    Array.isArray(raw.versions) && raw.versions.length > 0
      ? raw.versions.map((v, idx) => {
          const verReviews = Array.isArray(v.reviews)
            ? v.reviews.map((r) => normalizeReview(r, v.id))
            : idx === 0
              ? topLevelReviews
              : [];
          const filePath = v.file_path || v.dokumen_url || '';
          return {
            id: v.id,
            submission_id: v.submission_id || v.rps_submission_id || raw.id,
            nomor_versi: v.nomor_versi || idx + 1,
            catatan_perubahan: v.catatan_perubahan || v.catatan_revisi,
            diunggah_oleh: v.diunggah_oleh || dosenId,
            file_path: filePath,
            file_name: v.file_name || rpsDocumentLabel(filePath, v.nomor_versi || idx + 1),
            file_size: v.file_size,
            created_at: v.created_at || raw.created_at,
            reviews: verReviews,
          };
        })
      : [
          {
            id: defaultVersionId,
            submission_id: raw.id,
            nomor_versi: latestVer,
            diunggah_oleh: dosenId,
            file_path: raw.dokumen_url || '',
            file_name: rpsDocumentLabel(raw.dokumen_url || '', latestVer),
            created_at: raw.created_at || new Date().toISOString(),
            reviews: topLevelReviews,
          },
        ];

  const mergedReviews =
    topLevelReviews.length > 0
      ? topLevelReviews
      : versions.flatMap((v) => v.reviews || []);

  return {
    id: raw.id,
    course_id: raw.course_id,
    course_name: raw.course_name || raw.course?.nama_mk,
    academic_period_id: raw.academic_period_id,
    tahun_akademik: raw.tahun_akademik || raw.academic_period?.tahun_ajaran,
    dosen_pengampu_id: dosenId,
    dosen_penyusun_id: dosenId,
    dosen_pengampu_nama: raw.dosen_pengampu_nama || raw.dosen_pengampu?.nama_lengkap,
    gkm_reviewer_id: raw.gkm_reviewer_id,
    reviewer_ids: raw.reviewer_ids,
    status: normalizeStatus(raw.status),
    versi_terbaru: latestVer,
    nomor_versi: latestVer,
    dokumen_url: raw.dokumen_url || versions[versions.length - 1]?.file_path,
    catatan_pengaju: raw.catatan_pengaju || versions[versions.length - 1]?.catatan_perubahan,
    diajukan_at: raw.diajukan_at,
    disahkan_oleh: raw.disahkan_oleh,
    disahkan_at: raw.disahkan_at,
    catatan_pengesahan: raw.catatan_pengesahan,
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
    course:
      raw.course ||
      (raw.course_name
        ? {
            id: raw.course_id,
            kode_mk: raw.course_id.replace('course-', '').toUpperCase(),
            nama_mk: raw.course_name,
            sks: 3,
            is_active: true,
          }
        : undefined),
    academic_period:
      raw.academic_period ||
      (raw.tahun_akademik
        ? {
            id: raw.academic_period_id,
            tahun_ajaran: raw.tahun_akademik,
            semester: raw.semester === 'GENAP' ? 'GENAP' : 'GANJIL',
            tanggal_mulai: '',
            tanggal_selesai: '',
            is_aktif: false,
          }
        : undefined),
    dosen_pengampu:
      raw.dosen_pengampu ||
      (raw.dosen_pengampu_nama
        ? {
            id: dosenId,
            nama_lengkap: raw.dosen_pengampu_nama,
            email: '',
            tipe_pengguna: 'DOSEN',
            is_active: true,
            created_at: raw.created_at || new Date().toISOString(),
            updated_at: raw.updated_at || new Date().toISOString(),
          }
        : undefined),
    versions,
    reviews: mergedReviews,
    improvement_plans: raw.improvement_plans?.map(normalizePlan),
  };
}

/** Periode tempat RPS diajukan, mis. "2026/2027 Ganjil"; "-" bila tidak diketahui. */
export function rpsPeriodLabel(sub: Pick<EnrichedRpsSubmission, 'tahun_akademik' | 'academic_period'>): string {
  const year = sub.tahun_akademik || sub.academic_period?.tahun_ajaran;
  if (!year) return '-';
  const semester = sub.academic_period?.semester;
  return semester ? `${year} ${semester === 'GENAP' ? 'Genap' : 'Ganjil'}` : year;
}

/** Review pada siklus terakhir; review sebelumnya adalah riwayat revisi. */
export function latestRpsReview(sub: Pick<EnrichedRpsSubmission, 'reviews'>): RpsReview | undefined {
  return sub.reviews?.[sub.reviews.length - 1];
}

/** Review pada putaran terakhir: sejak revisi terakhir diminta. */
export function currentRpsReviews(sub: Pick<EnrichedRpsSubmission, 'reviews'>): RpsReview[] {
  const all = sub.reviews || [];
  const lastRevision = all.slice(0, -1).findLastIndex((r) => r.rekomendasi === 'PERLU_REVISI');
  return all.slice(lastRevision + 1);
}

/** Backend hanya mengirim ID dosen; lengkapi namanya dari referensi. */
async function withLecturers(subs: EnrichedRpsSubmission[]): Promise<EnrichedRpsSubmission[]> {
  let names: Map<string, string>;
  try {
    const res = await apiRequest<Array<{ id: string; nama?: string; nama_lengkap?: string }>>(API_ENDPOINTS.REF.LECTURERS);
    names = new Map((res.data || []).map((l) => [l.id, l.nama_lengkap || l.nama || '']));
  } catch {
    return subs;
  }
  return subs.map((s) => {
    const review = latestRpsReview(s);
    const reviewerId = review?.reviewer_id || s.gkm_reviewer_id;
    return {
      ...s,
      dosen_pengampu_nama: s.dosen_pengampu_nama || names.get(s.dosen_pengampu_id) || undefined,
      reviewer_nama:
        currentRpsReviews(s).map((r) => r.reviewer?.nama_lengkap || names.get(r.reviewer_id) || 'Dosen Reviewer').join(', ') ||
        (reviewerId ? names.get(reviewerId) || 'Dosen Reviewer' : undefined),
      disahkan_oleh_nama: s.disahkan_oleh ? names.get(s.disahkan_oleh) || 'Ketua Program Studi' : undefined,
    };
  });
}

/**
 * Backend RPS hanya mengirim `course_id`. Lengkapi kode & nama mata kuliah dari referensi agar
 * judul halaman tidak menampilkan ID mentah. Bila referensi gagal dimuat, data apa adanya dipakai.
 */
async function withCourses(subs: EnrichedRpsSubmission[]): Promise<EnrichedRpsSubmission[]> {
  if (subs.length === 0) return subs;
  let courses: Course[] = [];
  try {
    const res = await apiRequest<Course[]>(API_ENDPOINTS.REF.COURSES);
    courses = Array.isArray(res.data) ? res.data : [];
  } catch {
    return subs;
  }
  const byId = new Map(courses.map((c) => [c.id, c]));
  return subs.map((s) => {
    const course = byId.get(s.course_id);
    return course ? { ...s, course, course_name: s.course_name || course.nama_mk } : s;
  });
}

export const rpsService = {
  getSubmissions: async (params?: Record<string, unknown>): Promise<ApiResponse<EnrichedRpsSubmission[]>> => {
    try {
      const res = await apiRequest<RawRpsSubmission[]>(API_ENDPOINTS.RPS.LIST, { params });
      if (Array.isArray(res.data)) {
        return { ...res, data: await withLecturers(await withCourses(res.data.map(normalizeSubmission))) };
      }
    } catch (err) {
      // Backend tidak terjangkau: daftar kosong dengan success=false agar halaman bisa memberi tahu.
      return failedRead(err, [] as EnrichedRpsSubmission[]);
    }
    return { success: true, message: 'OK', data: [] };
  },

  getSubmissionById: async (id: string): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    try {
      const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.DETAIL(id));
      if (res.data) {
        const [sub] = await withLecturers(await withCourses([normalizeSubmission(res.data)]));
        return { ...res, data: sub };
      }
    } catch (err) {
      // Gangguan koneksi/server diteruskan apa adanya; selain itu dianggap tidak ditemukan.
      if (err instanceof ApiError && (err.status === 0 || err.status === 408 || err.status >= 500)) throw err;
    }
    throw new Error('Dokumen RPS tidak ditemukan');
  },

  createSubmission: async (data: {
    course_id: string;
    academic_period_id: string;
    dokumen_url?: string;
    catatan_pengaju?: string;
  }): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    // Pengajuan selalu dibuat sebagai draf; berkas diunggah dan diajukan oleh pemanggil
    // agar setiap kegagalan bisa dilaporkan ke pengguna.
    const created = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.CREATE, {
      method: 'POST',
      body: {
        course_id: data.course_id,
        academic_period_id: data.academic_period_id,
        dokumen_url: data.dokumen_url?.trim() || undefined,
        catatan_pengaju: data.catatan_pengaju,
      },
    });
    return { ...created, data: normalizeSubmission(created.data) };
  },

  updateSubmission: async (
    id: string,
    data: {
      course_id?: string;
      course_name?: string;
      academic_period_id?: string;
      tahun_akademik?: string;
      dokumen_url?: string;
      catatan_pengaju?: string;
      catatan_pengesahan?: string;
    }
  ): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    const resolvedDocUrl = data.dokumen_url?.trim() || undefined;
    const body: Record<string, unknown> = {};
    if (data.course_id) body.course_id = data.course_id;
    if (data.course_name) body.course_name = data.course_name;
    if (data.academic_period_id) body.academic_period_id = data.academic_period_id;
    if (data.tahun_akademik) body.tahun_akademik = data.tahun_akademik;
    if (resolvedDocUrl) body.dokumen_url = resolvedDocUrl;
    if (data.catatan_pengaju !== undefined) body.catatan_pengaju = data.catatan_pengaju;
    if (data.catatan_pengesahan !== undefined) body.catatan_pengesahan = data.catatan_pengesahan;

    const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.UPDATE(id), {
      method: 'PUT',
      body,
    });
    return { ...res, data: res.data ? normalizeSubmission(res.data) : ({} as EnrichedRpsSubmission) };
  },

  assignReviewers: async (id: string, reviewerIds: string[], tenggat: string): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.ASSIGN_REVIEWER(id), {
      method: 'POST',
      body: { reviewer_ids: reviewerIds, tenggat_review: tenggat },
    });
    return { ...res, data: res.data ? normalizeSubmission(res.data) : ({} as EnrichedRpsSubmission) };
  },

  submitForReview: async (id: string): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.SUBMIT(id), {
      method: 'POST',
    });
    return { ...res, data: res.data ? normalizeSubmission(res.data) : ({} as EnrichedRpsSubmission) };
  },

  reviewSubmission: async (
    id: string,
    data: {
      rekomendasi: 'DISETUJUI' | 'PERLU_REVISI';
      komentar: string;
      items?: Array<{ komponen: string; hasil: RpsItemResult; catatan?: string }>;
    }
  ): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.REVIEW(id), {
      method: 'POST',
      body: data,
    });
    return { ...res, data: res.data ? normalizeSubmission(res.data) : ({} as EnrichedRpsSubmission) };
  },

  updateReviewItems: async (
    reviewId: string,
    items: Array<{ komponen: string; hasil: RpsItemResult; catatan?: string }>
  ): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.RPS.REVIEW_ITEMS(reviewId), {
      method: 'PUT',
      body: { items },
    });
  },

  completeReview: async (
    reviewId: string,
    data: { rekomendasi: 'DISETUJUI' | 'PERLU_REVISI'; komentar: string }
  ): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.RPS.COMPLETE_REVIEW(reviewId), {
      method: 'POST',
      body: data,
    });
  },

  updateImprovementPlans: async (
    submissionId: string,
    plans: Array<{
      id: string;
      uraian?: string;
      target_komponen_rps?: string;
      status?: string;
      status_penerapan: string;
      catatan_penerapan?: string;
    }>
  ): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.RPS.IMPROVEMENT_PLANS(submissionId), {
      method: 'PUT',
      body: { plans },
    });
  },

  ratifySubmission: async (id: string, catatan?: string): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    const res = await apiRequest<RawRpsSubmission>(API_ENDPOINTS.RPS.RATIFY(id), {
      method: 'POST',
      body: catatan ? { catatan } : {},
    });
    return { ...res, data: res.data ? normalizeSubmission(res.data) : ({} as EnrichedRpsSubmission) };
  },

  approveSubmission: async (id: string, catatan?: string): Promise<ApiResponse<EnrichedRpsSubmission>> => {
    return rpsService.ratifySubmission(id, catatan);
  },

  getRecap: async (): Promise<ApiResponse<RpsRecap>> => {
    try {
      const res = await apiRequest<RpsRecap>(API_ENDPOINTS.RPS.RECAP);
      if (res.data) {
        const d = res.data;
        return {
          ...res,
          data: {
            ...d,
            total_rps: d.total_rps ?? d.total_pengajuan ?? d.total_mata_kuliah ?? 0,
            disahkan: d.disahkan ?? d.total_disetujui ?? d.status_distribusi?.DISAHKAN ?? 0,
            direview: d.direview ?? d.status_distribusi?.DIREVIEW ?? d.status_distribusi?.DIAJUKAN ?? 0,
            draf: d.draf ?? d.belum_mengumpulkan ?? d.status_distribusi?.DRAF ?? 0,
            persentase_kepatuhan: d.persentase_kepatuhan ?? 0,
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
        total_rps: 3,
        total_mata_kuliah: 3,
        total_pengajuan: 3,
        total_disetujui: 1,
        belum_mengumpulkan: 0,
        belum_selesai_revisi: 1,
        disahkan: 1,
        direview: 1,
        draf: 1,
        persentase_kepatuhan: 66.7,
      },
    };
  },
};

export default rpsService;
