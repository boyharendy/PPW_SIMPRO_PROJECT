import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import type { ApiResponse, PublicationRecap } from '@/lib/types/api';
import type { Publication, PublicationAuthor, PublicationReview, PublicationStageLog } from '@/lib/types';

type ServerPublication = Publication & {
  tipe?: Publication['jenis'];
  nama_jurnal_konferensi?: string;
  tahun_terbit?: number;
  url_publikasi?: string;
  created_by?: string;
};

function normalize(p: ServerPublication): Publication {
  return {
    ...p,
    jenis: p.tipe ?? p.jenis ?? 'JURNAL',
    nama_target: p.nama_jurnal_konferensi ?? p.nama_target ?? '-',
    tahun: p.tahun_terbit ?? p.tahun ?? new Date().getFullYear(),
    url: p.url_publikasi ?? p.url,
    dicatat_oleh: p.created_by ?? p.dicatat_oleh,
    authors: p.authors ?? [],
    stage_logs: p.stage_logs ?? [],
    reviews: p.reviews ?? [],
  };
}

export const publicationService = {
  getPublications: async (params?: Record<string, unknown>): Promise<ApiResponse<Publication[]>> => {
    const result = await apiRequest<ServerPublication[]>(API_ENDPOINTS.PUBLICATIONS.LIST, { params });
    return { ...result, data: (result.data ?? []).map(normalize) };
  },

  getVerificationQueue: async (): Promise<ApiResponse<Publication[]>> => {
    const result = await apiRequest<ServerPublication[]>(API_ENDPOINTS.PUBLICATIONS.VERIFICATION_QUEUE);
    return { ...result, data: (result.data ?? []).map(normalize) };
  },

  getReviews: async (): Promise<ApiResponse<Array<PublicationReview & { publication?: Publication }>>> => {
    return apiRequest<Array<PublicationReview & { publication?: Publication }>>(API_ENDPOINTS.PUBLICATIONS.REVIEWS_LIST);
  },

  getPublicationById: async (id: string): Promise<ApiResponse<Publication>> => {
    const result = await apiRequest<ServerPublication>(API_ENDPOINTS.PUBLICATIONS.DETAIL(id));
    return { ...result, data: normalize(result.data) };
  },

  createPublication: async (data: Partial<Publication>): Promise<ApiResponse<Publication>> => {
    const result = await apiRequest<ServerPublication>(API_ENDPOINTS.PUBLICATIONS.CREATE, {
      method: 'POST',
      body: {
        ...data,
        tipe: data.jenis,
        nama_jurnal_konferensi: data.nama_target,
        tahun_terbit: data.tahun,
        url_publikasi: data.url,
      },
    });
    return { ...result, data: result.data ? normalize(result.data) : (data as Publication) };
  },

  updatePublication: async (id: string, data: Partial<Publication>): Promise<ApiResponse<Publication>> => {
    const result = await apiRequest<ServerPublication>(API_ENDPOINTS.PUBLICATIONS.UPDATE(id), {
      method: 'PUT',
      body: {
        ...data,
        tipe: data.jenis,
        nama_jurnal_konferensi: data.nama_target,
        tahun_terbit: data.tahun,
        url_publikasi: data.url,
      },
    });
    return { ...result, data: result.data ? normalize(result.data) : (data as Publication) };
  },

  updateAuthors: async (id: string, authors: PublicationAuthor[]): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.AUTHORS(id), {
      method: 'PUT',
      body: { authors },
    });
  },

  assignVerifier: async (id: string, verifierId: string): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.VERIFIER(id), {
      method: 'PUT',
      body: { verifier_id: verifierId },
    });
  },

  deletePublication: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.PUBLICATIONS.DELETE(id), {
      method: 'DELETE',
    });
  },

  submitPublication: async (id: string, bukti: string): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.SUBMIT(id), {
      method: 'POST',
      body: { bukti },
    });
  },

  forwardToKinerja: async (id: string): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.PUBLICATIONS.FORWARD_KINERJA(id), { method: 'POST' });
  },

  addStageLog: async (id: string, data: Partial<PublicationStageLog>): Promise<ApiResponse<PublicationStageLog>> => {
    return apiRequest<PublicationStageLog>(API_ENDPOINTS.PUBLICATIONS.STAGES(id), {
      method: 'POST',
      body: data,
    });
  },

  verifyStage: async (
    stageId: string,
    data: { status: 'TERVERIFIKASI' | 'DITOLAK'; catatan?: string }
  ): Promise<ApiResponse<void>> => {
    return apiRequest<void>(API_ENDPOINTS.PUBLICATIONS.VERIFY_STAGE(stageId), {
      method: 'POST',
      body: data,
    });
  },

  updateStatus: async (
    id: string,
    data: { status: string; catatan?: string; bukti?: string; tanggal_tahap?: string }
  ): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.STATUS(id), {
      method: 'PATCH',
      body: data,
    });
  },

  verifyPublication: async (
    id: string,
    data: { status: string; catatan?: string; verifikator_nama?: string }
  ): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.VERIFY(id), {
      method: 'POST',
      body: data,
    });
  },

  assignReviewer: async (
    id: string,
    data: { reviewer_id: string; reviewer_nama?: string; tenggat_review?: string }
  ): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.REVIEWS(id), {
      method: 'POST',
      body: data,
    });
  },

  completeReview: async (
    reviewId: string,
    data: { rekomendasi: string; catatan: string }
  ): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.COMPLETE_REVIEW(reviewId), {
      method: 'POST',
      body: data,
    });
  },

  addReview: async (
    id: string,
    data: { reviewer_id: string; catatan: string; rekomendasi: string }
  ): Promise<ApiResponse<Publication>> => {
    return apiRequest<Publication>(API_ENDPOINTS.PUBLICATIONS.REVIEWS(id), {
      method: 'POST',
      body: data,
    });
  },

  getRecap: async (params?: Record<string, unknown>): Promise<ApiResponse<PublicationRecap>> => {
    return apiRequest<PublicationRecap>(API_ENDPOINTS.PUBLICATIONS.RECAP, { params });
  },
};

export default publicationService;
