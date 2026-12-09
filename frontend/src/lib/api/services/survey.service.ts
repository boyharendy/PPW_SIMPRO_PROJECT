import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockSurveyTemplates,
  mockSurveyInvitations,
  mockSurveyResponses,
  mockPlacements,
} from '@/lib/mock-data';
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

interface BackendInvitation extends Partial<PartnerSurveyInvitation> {
  survey_id?: string;
  partner_id?: string;
  nama_mitra?: string;
  nama_mahasiswa?: string;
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
    id: raw.id || `srv-${Date.now()}`,
    program: normalizeProgram(raw.program),
    nama: raw.nama || raw.judul || 'Instrumen Survei Kepuasan Mitra',
    skala_maks: raw.skala_maks || maxScaleFromQuestions || 5,
    status,
    dibuat_oleh: raw.dibuat_oleh || 'a0000000-0000-0000-0000-000000000004',
    created_at: raw.created_at || new Date().toISOString(),
    updated_at: raw.updated_at || new Date().toISOString(),
    aspek,
    total_responden: raw.total_responden ?? 0,
  };
}

function toBackendSurveyPayload(data: Partial<PartnerSurveyTemplate>): Record<string, unknown> {
  const skalaMaks = data.skala_maks || 5;
  const aspekList = data.aspek || [];
  return {
    id: data.id,
    judul: data.nama || 'Instrumen Survei Kepuasan Mitra',
    nama: data.nama || 'Instrumen Survei Kepuasan Mitra',
    program: data.program || 'KP',
    tahun_akademik: '2024/2025',
    skala_maks: skalaMaks,
    status: data.status || 'DRAF',
    is_active: data.status === 'AKTIF',
    questions: aspekList.map((a, idx) => ({
      id: a.id || `q-${Date.now()}-${idx + 1}`,
      survey_id: data.id || '',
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
        : 'TERKIRIM';

  const channel: SurveyDeliveryChannel =
    raw.dikirim_via === 'WHATSAPP' || raw.dikirim_via === 'MANUAL' ? raw.dikirim_via : 'EMAIL';

  return {
    id: raw.id || `inv-${Date.now()}`,
    template_id: raw.template_id || raw.survey_id || 'srv-001',
    placement_id: raw.placement_id || 'pl-001',
    token_hash: raw.token_hash || raw.token || '',
    token_plain: raw.token_plain || raw.token,
    status,
    dikirim_via: channel,
    dikirim_at: raw.dikirim_at || raw.created_at || new Date().toISOString(),
    kedaluwarsa_at: raw.kedaluwarsa_at || raw.expired_at || new Date(Date.now() + 30 * 86400000).toISOString(),
    jumlah_pengingat: raw.jumlah_pengingat ?? 0,
    dibuat_oleh: raw.dibuat_oleh || 'a0000000-0000-0000-0000-000000000004',
    created_at: raw.created_at || new Date().toISOString(),
    template: raw.template,
    placement: raw.placement,
    nama_mitra: raw.nama_mitra || raw.placement?.partner?.nama_mitra,
    nama_mahasiswa: raw.nama_mahasiswa || raw.placement?.student?.nama_lengkap,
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
    try {
      const res = await apiRequest<BackendSurvey[]>(API_ENDPOINTS.SURVEYS.LIST, { params });
      if (Array.isArray(res.data)) {
        const normalized = res.data.map(normalizeTemplate);
        if (normalized.length > 0) {
          storageSync.set(STORAGE_KEYS.SURVEYS, normalized);
          return { ...res, data: normalized };
        }
      }
    } catch {
      // Fallback ke storage lokal bila server offline
    }
    const local = storageSync.get<PartnerSurveyTemplate[]>(STORAGE_KEYS.SURVEYS, mockSurveyTemplates);
    return { success: true, message: 'OK', data: local };
  },

  getSurveyById: async (id: string): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    try {
      const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.DETAIL(id));
      if (res.data) {
        return { ...res, data: normalizeTemplate(res.data) };
      }
    } catch {
      // Fallback
    }
    const list = storageSync.get<PartnerSurveyTemplate[]>(STORAGE_KEYS.SURVEYS, mockSurveyTemplates);
    const found = list.find((s) => s.id === id) || mockSurveyTemplates[0];
    return { success: true, message: 'OK', data: found };
  },

  createSurvey: async (data: Partial<PartnerSurveyTemplate>): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    try {
      const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.CREATE, {
        method: 'POST',
        body: toBackendSurveyPayload(data),
      });
      if (res.data) {
        const normalized = normalizeTemplate(res.data);
        storageSync.prepend(STORAGE_KEYS.SURVEYS, normalized, mockSurveyTemplates);
        return { ...res, data: normalized };
      }
    } catch {
      // Fallback lokal
    }

    const fallback: PartnerSurveyTemplate = normalizeTemplate({
      ...data,
      id: data.id || `tmpl-${(data.program || 'kp').toLowerCase()}-${Date.now()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    storageSync.prepend(STORAGE_KEYS.SURVEYS, fallback, mockSurveyTemplates);
    return { success: true, message: 'Instrumen survei berhasil dibuat', data: fallback };
  },

  updateSurvey: async (id: string, data: Partial<PartnerSurveyTemplate>): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    storageSync.update(STORAGE_KEYS.SURVEYS, id, data, mockSurveyTemplates);
    try {
      const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.UPDATE(id), {
        method: 'PUT',
        body: toBackendSurveyPayload({ ...data, id }),
      });
      if (res.data) {
        return { ...res, data: normalizeTemplate(res.data) };
      }
    } catch {
      // Fallback lokal
    }
    const list = storageSync.get<PartnerSurveyTemplate[]>(STORAGE_KEYS.SURVEYS, mockSurveyTemplates);
    const updated = list.find((s) => s.id === id) || mockSurveyTemplates[0];
    return { success: true, message: 'Instrumen survei berhasil diperbarui', data: updated };
  },

  activateTemplate: async (id: string): Promise<ApiResponse<void>> => {
    storageSync.update(STORAGE_KEYS.SURVEYS, id, { status: 'AKTIF' }, mockSurveyTemplates);
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.ACTIVATE(id), { method: 'POST' });
  },

  duplicateTemplate: async (id: string): Promise<ApiResponse<PartnerSurveyTemplate>> => {
    const res = await apiRequest<BackendSurvey>(API_ENDPOINTS.SURVEYS.DUPLICATE(id), { method: 'POST' });
    return { ...res, data: normalizeTemplate(res.data) };
  },

  archiveTemplate: async (id: string): Promise<ApiResponse<void>> => {
    storageSync.update(STORAGE_KEYS.SURVEYS, id, { status: 'ARSIP' }, mockSurveyTemplates);
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.ARCHIVE(id), { method: 'POST' });
  },

  deleteSurvey: async (id: string): Promise<ApiResponse<void>> => {
    storageSync.remove(STORAGE_KEYS.SURVEYS, id, mockSurveyTemplates);
    try {
      return await apiRequest<void>(API_ENDPOINTS.SURVEYS.DELETE(id), { method: 'DELETE' });
    } catch {
      return { success: true, message: 'Dihapus', data: undefined };
    }
  },

  getPlacements: async (params?: { program?: string; academic_period_id?: string }): Promise<ApiResponse<StudentPlacement[]>> => {
    try {
      const res = await apiRequest<Array<StudentPlacement & {
        nama_mahasiswa?: string;
        nim?: string;
        nama_mitra?: string;
        periode_label?: string;
      }>>(API_ENDPOINTS.SURVEYS.PLACEMENTS, { params });
      if (Array.isArray(res.data) && res.data.length > 0) {
        const mapped: StudentPlacement[] = res.data.map((p) => ({
          ...p,
          program: normalizeProgram(p.program),
          tanggal_mulai: p.tanggal_mulai || '2024-09-01',
          tanggal_selesai: p.tanggal_selesai || '2024-12-20',
          student: p.student || (p.nama_mahasiswa
            ? {
                id: p.student_id,
                nomor_induk: p.nim || '-',
                nama_lengkap: p.nama_mahasiswa,
                email: '',
                tipe_pengguna: 'MAHASISWA',
                angkatan: 2022,
                status_akademik: 'AKTIF',
                is_active: true,
                created_at: '2024-01-01',
                updated_at: '2024-01-01',
              }
            : undefined),
          partner: p.partner || (p.nama_mitra
            ? {
                id: p.partner_id,
                nama_mitra: p.nama_mitra,
                nama_kontak: 'Pembimbing Mitra',
                is_active: true,
              }
            : undefined),
        }));
        return { ...res, data: mapped };
      }
    } catch {
      // Fallback
    }
    return { success: true, message: 'OK', data: mockPlacements };
  },

  getInvitations: async (surveyId?: string): Promise<ApiResponse<ReturnType<typeof normalizeInvitation>[]>> => {
    try {
      const res = await apiRequest<BackendInvitation[]>(API_ENDPOINTS.SURVEYS.INVITATIONS, {
        params: surveyId ? { survey_id: surveyId } : undefined,
      });
      if (Array.isArray(res.data)) {
        const normalized = res.data.map(normalizeInvitation);
        storageSync.set(STORAGE_KEYS.SURVEY_INVITATIONS, normalized);
        return { ...res, data: normalized };
      }
    } catch {
      // Fallback
    }
    const local = storageSync.get<PartnerSurveyInvitation[]>(STORAGE_KEYS.SURVEY_INVITATIONS, mockSurveyInvitations);
    return { success: true, message: 'OK', data: local.map(normalizeInvitation) };
  },

  createInvitation: async (data: {
    template_id: string;
    placement_id?: string;
    partner_id?: string;
    nama_mitra?: string;
    nama_mahasiswa?: string;
    program?: string;
    nama_pembimbing?: string;
    email_tujuan?: string;
    dikirim_via?: SurveyDeliveryChannel;
  }): Promise<ApiResponse<ReturnType<typeof normalizeInvitation>>> => {
    try {
      const res = await apiRequest<BackendInvitation>(API_ENDPOINTS.SURVEYS.INVITATIONS, {
        method: 'POST',
        body: {
          survey_id: data.template_id,
          partner_id: data.partner_id || 'partner-001',
          nama_mitra: data.nama_mitra,
          placement_id: data.placement_id,
          nama_mahasiswa: data.nama_mahasiswa,
          program: data.program || 'KP',
          nama_pembimbing: data.nama_pembimbing || 'Pembimbing Lapangan',
          email_tujuan: data.email_tujuan || 'mitra@perusahaan.co.id',
          dikirim_via: data.dikirim_via || 'EMAIL',
        },
      });
      if (res.data) {
        const normalized = normalizeInvitation(res.data);
        storageSync.prepend(STORAGE_KEYS.SURVEY_INVITATIONS, normalized, mockSurveyInvitations);
        return { ...res, data: normalized };
      }
    } catch {
      // Fallback lokal
    }
    const fallback = normalizeInvitation({
      id: `inv-${Date.now()}`,
      template_id: data.template_id,
      placement_id: data.placement_id || 'place-1',
      token: `tok-${Date.now().toString(36)}`,
      status: 'TERKIRIM',
      dikirim_via: data.dikirim_via || 'EMAIL',
      nama_mitra: data.nama_mitra,
      nama_mahasiswa: data.nama_mahasiswa,
      nama_pembimbing: data.nama_pembimbing,
      email_tujuan: data.email_tujuan,
      created_at: new Date().toISOString(),
    });
    storageSync.prepend(STORAGE_KEYS.SURVEY_INVITATIONS, fallback, mockSurveyInvitations);
    return { success: true, message: 'Undangan survei disimpan', data: fallback };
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
        sumber: 'INPUT_KOORDINATOR',
      },
    });
  },

  voidResponse: async (id: string, alasan: string): Promise<ApiResponse<void>> => {
    storageSync.update(STORAGE_KEYS.SURVEY_RESPONSES, id, { status: 'VOID' }, mockSurveyResponses);
    return apiRequest<void>(API_ENDPOINTS.SURVEYS.VOID_RESPONSE(id), {
      method: 'POST',
      body: { alasan },
    }).catch(() => ({ success: true, message: 'Respons dibatalkan (VOID)', data: undefined as unknown as void }));
  },

  getResponses: (): PartnerSurveyResponse[] => {
    return storageSync.get<PartnerSurveyResponse[]>(STORAGE_KEYS.SURVEY_RESPONSES, mockSurveyResponses);
  },

  saveResponseLocal: (resp: PartnerSurveyResponse): PartnerSurveyResponse[] => {
    return storageSync.prepend(STORAGE_KEYS.SURVEY_RESPONSES, resp, mockSurveyResponses);
  },

  getRecap: async (id: string): Promise<ApiResponse<SurveyRecap>> => {
    try {
      const res = await apiRequest<SurveyRecap>(API_ENDPOINTS.SURVEYS.RECAP(id));
      if (res.data) {
        return { ...res, data: normalizeRecap(id, res.data) };
      }
    } catch {
      // Fallback rekap lokal
    }
    return {
      success: true,
      message: 'OK',
      data: normalizeRecap(id, {
        template_id: id,
        total_undangan: 15,
        total_responden: 12,
        response_rate: 80,
        rata_rata_skor: 4.58,
        skala_maks: 5,
        skor_per_aspek: {
          'Etika & Sikap Profesional': 4.8,
          'Kompetensi Teknis Bidang': 4.5,
          'Komunikasi & Kolaborasi Tim': 4.45,
        },
        skor_per_program: { KP: 4.6, PSI: 4.5, PDLK: 4.65 },
        tren_periode: [
          { periode: 'Genap 2023/2024', skor_rata_rata: 4.42, responden: 10 },
          { periode: 'Ganjil 2024/2025', skor_rata_rata: 4.58, responden: 12 },
        ],
      }),
    };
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
