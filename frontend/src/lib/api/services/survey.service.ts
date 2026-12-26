import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { currentAcademicYear } from '@/lib/academic-period';
import { isUuid, readList } from './service-helpers';
import type { ApiResponse, SurveyRecap } from '@/lib/types/api';
import type {
  PartnerSurveyTemplate,
  PartnerSurveyAspect,
  PartnerSurveyInvitation,
  PartnerSurveyResponse,
  StudentPlacement,
  SurveyProgram,
  SurveyTemplateStatus,
  SurveyInvitationStatus,
  SurveyDeliveryChannel,
} from '@/lib/types';

interface BackendSurveyQuestion {
  id: string;
  survey_id?: string;
  template_id?: string;
  aspek?: string;
  nama_aspek?: string;
  pertanyaan?: string;
  deskripsi?: string;
  bobot?: number;
  urutan: number;
  skala_min?: number;
  skala_max?: number;
  is_active?: boolean;
}

interface BackendSurvey extends Partial<PartnerSurveyTemplate> {
  judul?: string;
  tahun_akademik?: string;
  is_active?: boolean;
  questions?: BackendSurveyQuestion[];
}

interface BackendResponse {
  id: string;
  invitation_id?: string;
  survey_id: string;
  partner_id?: string;
  placement_id?: string;
  nama_mitra?: string;
  nama_mahasiswa?: string;
  program?: string;
  nama_pengisi: string;
  jabatan?: string;
  sumber?: string;
  diinput_oleh?: string;
  status?: string;
  is_void?: boolean;
  saran_masukan?: string;
  submitted_at?: string;
  answers?: Array<{ question_id: string; nilai: number; catatan?: string }>;
}

function normalizeResponse(raw: BackendResponse): PartnerSurveyResponse {
  return {
    id: raw.id,
    template_id: raw.survey_id,
    placement_id: raw.placement_id || '',
    invitation_id: raw.invitation_id || undefined,
    nama_mitra: raw.nama_mitra || undefined,
    nama_mahasiswa: raw.nama_mahasiswa || undefined,
    program: raw.program ? normalizeProgram(raw.program) : undefined,
    sumber: raw.sumber === 'INPUT_KOORDINATOR' ? 'INPUT_KOORDINATOR' : 'TAUTAN_MITRA',
    status: raw.is_void || raw.status === 'VOID' ? 'VOID' : 'TERKIRIM',
    nama_pengisi: raw.nama_pengisi,
    jabatan_pengisi: raw.jabatan || undefined,
    komentar: raw.saran_masukan || undefined,
    diinput_oleh: raw.diinput_oleh || undefined,
    submitted_at: raw.submitted_at || '',
    answers: (raw.answers || []).map((a, idx) => ({
      id: `${raw.id}-${idx}`,
      response_id: raw.id,
      aspect_id: a.question_id,
      skor: a.nilai,
      catatan: a.catatan,
    })),
  };
}

interface BackendInvitation extends Partial<PartnerSurveyInvitation> {
  survey_id?: string;
  partner_id?: string;
  nama_mitra?: string;
  nama_mahasiswa?: string;
  nim?: string;
  program?: string;
  periode?: string;
  token?: string;
  nama_pembimbing?: string;
  email_tujuan?: string;
  is_completed?: boolean;
  expired_at?: string;
}

function normalizeProgram(prog?: string): SurveyProgram {
  if (prog === 'PSI' || prog === 'PROYEK_SISTEM_INFORMASI') return 'PSI';
  if (prog === 'PDLK' || prog === 'PEMBELAJARAN_DILUAR_KAMPUS') return 'PDLK';
  return 'KP';
}

function normalizeTemplate(raw: BackendSurvey): PartnerSurveyTemplate {
  const status: SurveyTemplateStatus =
    raw.status === 'AKTIF' || raw.status === 'ARSIP' || raw.status === 'DRAF'
      ? raw.status
      : (raw.status as string | undefined) === 'DIARSIPKAN'
        ? 'ARSIP'
        : raw.is_active
          ? 'AKTIF'
          : 'DRAF';

  const aspectsFromQuestions: PartnerSurveyAspect[] | undefined = Array.isArray(raw.questions)
    ? raw.questions.map((q, idx) => ({
        id: q.id || `asp-${idx + 1}`,
        template_id: raw.id || q.survey_id || '',
        nama_aspek: q.nama_aspek || q.aspek || `Aspek ${idx + 1}`,
        deskripsi: q.deskripsi || q.pertanyaan || '',
        bobot: typeof q.bobot === 'number' && q.bobot > 0 ? q.bobot : Math.round(100 / Math.max(raw.questions?.length || 1, 1)),
        urutan: q.urutan || idx + 1,
        is_active: q.is_active !== false,
      }))
    : undefined;

  const aspek = Array.isArray(raw.aspek) && raw.aspek.length > 0 ? raw.aspek : aspectsFromQuestions || [];
  const maxScaleFromQuestions = raw.questions?.[0]?.skala_max;

  return {
    id: raw.id || '',
    program: normalizeProgram(raw.program),
    nama: raw.nama || raw.judul || 'Instrumen Survei Kepuasan Mitra',
    tahun_akademik: raw.tahun_akademik || '',
    skala_maks: raw.skala_maks || maxScaleFromQuestions || 5,
    status,
    dibuat_oleh: raw.dibuat_oleh || '',
    created_at: raw.created_at || '',
    updated_at: raw.updated_at || '',
    aspek,
    total_responden: raw.total_responden ?? 0,
  };
}

function toBackendSurveyPayload(data: Partial<PartnerSurveyTemplate>): Record<string, unknown> {
  const skalaMaks = data.skala_maks || 5;
  const aspekList = data.aspek || [];
  return {
    id: isUuid(data.id) ? data.id : undefined,
    judul: data.nama || 'Instrumen Survei Kepuasan Mitra',
    nama: data.nama || 'Instrumen Survei Kepuasan Mitra',
    program: data.program || 'KP',
    tahun_akademik: data.tahun_akademik || currentAcademicYear(),
    skala_maks: skalaMaks,
    status: data.status || 'DRAF',
    is_active: data.status === 'AKTIF',
    questions: aspekList.map((a, idx) => ({
      // ID butir dibuat database; ID sementara dari browser tidak dikirim.
      id: isUuid(a.id) ? a.id : undefined,
      survey_id: isUuid(data.id) ? data.id : undefined,
      aspek: a.nama_aspek,
      pertanyaan: a.deskripsi || `Penilaian terhadap aspek ${a.nama_aspek}`,
      bobot: a.bobot,
      urutan: a.urutan || idx + 1,
      skala_min: 1,
      skala_max: skalaMaks,
      is_active: a.is_active !== false,
    })),
  };
}

function normalizeInvitation(raw: BackendInvitation): PartnerSurveyInvitation & {
  nama_mitra?: string;
  nama_mahasiswa?: string;
  nim?: string;
  nama_pembimbing?: string;
  email_tujuan?: string;
  program?: SurveyProgram;
  periode?: string;
} {
  const status: SurveyInvitationStatus =
    raw.status === 'DIBUAT' ||
    raw.status === 'TERKIRIM' ||
    raw.status === 'DIISI' ||
    raw.status === 'KEDALUWARSA' ||
    raw.status === 'DIBATALKAN'
      ? raw.status
      : raw.is_completed
        ? 'DIISI'
        : 'DIBUAT';

  const channel: SurveyDeliveryChannel =
    raw.dikirim_via === 'WHATSAPP' || raw.dikirim_via === 'MANUAL' ? raw.dikirim_via : 'EMAIL';

  return {
    id: raw.id || '',
    template_id: raw.template_id || raw.survey_id || '',
    placement_id: raw.placement_id || '',
    token_hash: raw.token_hash || raw.token || '',
    token_plain: raw.token_plain || raw.token,
    status,
    dikirim_via: channel,
    dikirim_at: raw.dikirim_at || raw.created_at || '',
    kedaluwarsa_at: raw.kedaluwarsa_at || raw.expired_at || '',
    jumlah_pengingat: raw.jumlah_pengingat ?? 0,
    dibuat_oleh: raw.dibuat_oleh || '',
    created_at: raw.created_at || '',
    template: raw.template,
    placement: raw.placement,
    nama_mitra: raw.nama_mitra || raw.placement?.partner?.nama_mitra,
    nama_mahasiswa: raw.nama_mahasiswa || raw.placement?.student?.nama_lengkap,
    nim: raw.nim || raw.placement?.student?.nomor_induk,
    nama_pembimbing: raw.nama_pembimbing || raw.placement?.partner?.nama_kontak,
    email_tujuan: raw.email_tujuan || raw.placement?.partner?.email_kontak,
    program: raw.program ? normalizeProgram(raw.program) : raw.placement?.program,
    periode: raw.periode,
  };
}

function normalizeRecap(id: string, raw?: Partial<SurveyRecap>): SurveyRecap {
  const avg = raw?.rata_rata_skor ?? raw?.skor_rata_rata ?? 0;
  return {
    template_id: raw?.template_id || raw?.survey_id || id,
    survey_id: raw?.survey_id || raw?.template_id || id,
    judul: raw?.judul,
    total_undangan: raw?.total_undangan ?? 0,
    total_responden: raw?.total_responden ?? 0,
    response_rate: raw?.response_rate ?? 0,
    undangan_terisi: raw?.undangan_terisi ?? 0,
    rata_rata_skor: avg,
    skor_rata_rata: avg,
    skala_maks: raw?.skala_maks || 5,
    skor_per_aspek: raw?.skor_per_aspek || {},
    skor_per_program: raw?.skor_per_program || {},
    skor_per_mitra: raw?.skor_per_mitra || {},
    tren_periode: raw?.tren_periode || [],
  };
}

export const surveyService = {
  getSurveys: async (params?: Record<string, unknown>): Promise<ApiResponse<PartnerSurveyTemplate[]>> => {
    const res = await readList(() => apiRequest<BackendSurvey[]>(API_ENDPOINTS.SURVEYS.LIST, { params }));
    return { ...res, data: res.data.map(normalizeTemplate) };
  },

  getSurveyById: async (id: string): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.DETAIL(id));
    if (!res.data) throw new Error('Instrumen survei tidak ditemukan');
    return { ...res, data: normalizeTemplate(res.data) };
  },

  createSurvey: async (data: Partial<PartnerSurveyTemplate>): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.CREATE, {
      method: 'POST',
      body: toBackendSurveyPayload(data),
    });
    return { ...res, data: normalizeTemplate(res.data) };
  },

  updateSurvey: async (id: string, data: Partial<PartnerSurveyTemplate>): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.UPDATE(id), {
      method: 'PUT',
      body: toBackendSurveyPayload({ ...data, id }),
    });
    return { ...res, data: normalizeTemplate({ ...res.data, id: res.data?.id || id }) };
  },

  activateTemplate: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.ACTIVATE(id), { method: 'POST' });
  },

  duplicateTemplate: async (id: string): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.DUPLICATE(id), { method: 'POST' });
    return { ...res, data: normalizeTemplate(res.data) };
  },

  archiveTemplate: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.ARCHIVE(id), { method: 'POST' });
  },

  deleteSurvey: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.DELETE(id), { method: 'DELETE' });
  },

  getPlacements: async (params?: { program?: string; academic_period_id?: string }): Promise<ApiResponse<StudentPlacement[]>> => {
    const res = await readList(() =>
      apiRequest<Array<StudentPlacement & { nama_mahasiswa?: string; nim?: string; nama_mitra?: string; periode_label?: string }>>(
        API_ENDPOINTS.SURVEYS.PLACEMENTS,
        { params }
      )
    );
    const mapped: StudentPlacement[] = res.data.map((p) => ({
      ...p,
      program: normalizeProgram(p.program),
      tanggal_mulai: p.tanggal_mulai || '',
      tanggal_selesai: p.tanggal_selesai || '',
      student:
        p.student ||
        (p.nama_mahasiswa
          ? {
              id: p.student_id,
              nomor_induk: p.nim || '-',
              nama_lengkap: p.nama_mahasiswa,
              email: '',
              tipe_pengguna: 'MAHASISWA',
              status_akademik: 'AKTIF',
              is_active: true,
              created_at: '',
              updated_at: '',
            }
          : undefined),
      partner:
        p.partner ||
        (p.nama_mitra ? { id: p.partner_id, nama_mitra: p.nama_mitra, nama_kontak: '', is_active: true } : undefined),
    }));
    return { ...res, data: mapped };
  },

  getInvitations: async (surveyId?: string): Promise<ApiResponse<ReturnType<typeof normalizeInvitation>[]>> => {
    const res = await readList(() =>
      apiRequest<BackendInvitation[]>(API_ENDPOINTS.SURVEYS.INVITATIONS, {
        params: surveyId ? { survey_id: surveyId } : undefined,
      })
    );
    return { ...res, data: res.data.map(normalizeInvitation) };
  },

  createInvitation: async (data: {
    template_id: string;
    placement_id?: string;
    partner_id?: string;
    nama_mitra?: string;
    nama_mahasiswa?: string;
    nim?: string;
    program?: string;
    nama_pembimbing?: string;
    email_tujuan?: string;
    periode?: string;
    dikirim_via?: SurveyDeliveryChannel;
  }): Promise<ApiResponse<ReturnType<typeof normalizeInvitation>>> => {
    if (!isUuid(data.partner_id)) throw new Error('Mitra penempatan belum terdaftar di data referensi.');
    const email = data.email_tujuan?.trim() || '';
    const res = await apiRequest<BackendInvitation>(API_ENDPOINTS.SURVEYS.INVITATIONS, {
      method: 'POST',
      body: {
        survey_id: data.template_id,
        partner_id: data.partner_id,
        nama_mitra: data.nama_mitra,
        placement_id: isUuid(data.placement_id) ? data.placement_id : undefined,
        nama_mahasiswa: data.nama_mahasiswa,
        nim: data.nim?.trim() || undefined,
        program: data.program || 'KP',
        nama_pembimbing: data.nama_pembimbing || 'Pembimbing Lapangan',
        email_tujuan: email,
        periode: data.periode || undefined,
        dikirim_via: email ? data.dikirim_via || 'EMAIL' : 'WHATSAPP',
      },
    });
    return { ...res, data: normalizeInvitation(res.data) };
  },

  sendInvitation: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.SEND_INVITATION(id), { method: 'POST' });
  },

  remindInvitation: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.REMIND_INVITATION(id), { method: 'POST' });
  },

  resendInvitation: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.RESEND_INVITATION(id), { method: 'POST' });
  },

  cancelInvitation: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.CANCEL_INVITATION(id), { method: 'POST' });
  },

  submitManualResponse: async (payload: {
    survey_id: string;
    invitation_id?: string;
    partner_id?: string;
    nama_mitra?: string;
    placement_id?: string;
    nama_mahasiswa?: string;
    program?: string;
    periode?: string;
    nama_pengisi: string;
    jabatan?: string;
    alasan_input_manual: string;
    bukti_dokumen_url?: string;
    saran_masukan?: string;
    answers: Array<{ question_id: string; aspek?: string; nilai: number; catatan?: string }>;
  }): Promise<ApiResponse<null>> => {
    return apiRequest<null>(API_ENDPOINTS.SURVEYS.MANUAL_RESPONSE, {
      method: 'POST',
      body: {
        ...payload,
        invitation_id: isUuid(payload.invitation_id) ? payload.invitation_id : undefined,
        partner_id: isUuid(payload.partner_id) ? payload.partner_id : undefined,
        placement_id: isUuid(payload.placement_id) ? payload.placement_id : undefined,
        sumber: 'INPUT_KOORDINATOR',
      },
    });
  },

  voidResponse: async (id: string, alasan: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.VOID_RESPONSE(id), {
      method: 'POST',
      body: { alasan },
    });
  },

  /** Respons mitra yang tersimpan di database (termasuk input manual & VOID). */
  getResponses: async (surveyId?: string): Promise<ApiResponse<PartnerSurveyResponse[]>> => {
    const res = await readList(() =>
      apiRequest<BackendResponse[]>(API_ENDPOINTS.SURVEYS.RESPONSES, {
        params: surveyId ? { survey_id: surveyId } : undefined,
      })
    );
    return { ...res, data: res.data.map(normalizeResponse) };
  },

  getRecap: async (id: string): Promise<ApiResponse<SurveyRecap>> => {
    try {
      const res = await apiRequest<SurveyRecap>(API_ENDPOINTS.SURVEYS.RECAP(id));
      if (res.data) {
        return { ...res, data: normalizeRecap(id, res.data) };
      }
    } catch {
      // Rekap tidak dapat dimuat → kembalikan kosong; jangan menampilkan angka pengganti.
    }
    return { success: false, message: 'Rekap kepuasan mitra belum dapat dimuat.', data: null as unknown as SurveyRecap };
  },

  getPublicSurvey: async (token: string): Promise<ApiResponse<{
    survey: PartnerSurveyTemplate;
    invitation: ReturnType<typeof normalizeInvitation>;
    aspects: PartnerSurveyAspect[];
  }>> => {
    const res = await apiRequest<{
      survey: BackendSurvey;
      invitation: BackendInvitation;
      aspects?: PartnerSurveyAspect[];
    }>(API_ENDPOINTS.PUBLIC.SURVEY_DETAIL(token), { requiresAuth: false });

    const survey = normalizeTemplate(res.data.survey);
    const invitation = normalizeInvitation(res.data.invitation);
    const aspects = res.data.aspects && res.data.aspects.length > 0 ? res.data.aspects : survey.aspek || [];
    return {
      ...res,
      data: { survey, invitation, aspects },
    };
  },

  submitPublicResponse: async (
    token: string,
    data: Partial<PartnerSurveyResponse> & {
      jabatan?: string;
      saran_masukan?: string;
       registrar_answers?: Array<{ question_id: string; aspek?: string; nilai: number; catatan?: string }>;
    }
  ): Promise<ApiResponse<{ message: string; submission_id?: string }>> => {
    const normalizedAnswers = Array.isArray(data.registrar_answers)
      ? data.registrar_answers
      : (data.answers || []).map((a) => {
          const item = a as unknown as {
            question_id?: string;
            aspect_id?: string;
            aspek?: string;
            nilai?: number;
            skor?: number;
            catatan?: string;
          };
          return {
            question_id: item.question_id || item.aspect_id || '',
            aspek: item.aspek,
            nilai: item.nilai ?? item.skor ?? 0,
            catatan: item.catatan,
          };
        });

    return apiRequest(API_ENDPOINTS.PUBLIC.SURVEY_SUBMIT(token), {
      method: 'POST',
      body: {
        invitation_token: token,
        nama_pengisi: data.nama_pengisi || 'Responden Mitra',
        jabatan: data.jabatan || data.jabatan_pengisi,
        saran_masukan: data.saran_masukan || data.komentar,
        sumber: 'TAUTAN_MITRA',
        answers: normalizedAnswers,
      },
      requiresAuth: false,
    });
  },
};

export default surveyService;
