import { apiRequest, ApiError } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockHimpunanProkers,
  mockHimpunanProposals,
  mockHimpunanLpjs,
  mockHimpunanDeviationReports,
} from '@/lib/mock-data';
import type { ApiResponse } from '@/lib/types/api';
import type {
  HimpunanProker,
  HimpunanProposal,
  HimpunanLpj,
  HimpunanDeviationReport,
} from '@/lib/types';

export const himpunanService = {
  getProkers: async (params?: { periode?: string; status?: string }): Promise<ApiResponse<HimpunanProker[]>> => {
    try {
      const res = await apiRequest<HimpunanProker[]>(API_ENDPOINTS.HIMPUNAN.PROKERS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.HIMPUNAN_PROKERS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<HimpunanProker[]>(STORAGE_KEYS.HIMPUNAN_PROKERS, mockHimpunanProkers);
    return { success: true, message: 'OK', data: local };
  },

  createProker: async (data: Partial<HimpunanProker>): Promise<ApiResponse<HimpunanProker>> => {
    const newProker: HimpunanProker = {
      id: data.id || `proker-${Date.now()}`,
      nama_kegiatan: data.nama_kegiatan || '',
      tujuan: data.tujuan || '',
      indikator_keberhasilan: data.indikator_keberhasilan || '',
      periode_kepengurusan: data.periode_kepengurusan || '2024/2025',
      tanggal_rencana_mulai: data.tanggal_rencana_mulai || new Date().toISOString().split('T')[0],
      tanggal_rencana_selesai: data.tanggal_rencana_selesai || new Date().toISOString().split('T')[0],
      total_anggaran_rencana: data.total_anggaran_rencana || 0,
      anggaran_per_pos: data.anggaran_per_pos || [],
      sumber_dana: data.sumber_dana || [],
      status: data.status || 'TERDAFTAR',
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_PROKERS, newProker, mockHimpunanProkers);
    try {
      return await apiRequest<HimpunanProker>(API_ENDPOINTS.HIMPUNAN.PROKER_CREATE, {
        method: 'POST',
        body: newProker,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Proker himpunan disimpan', data: newProker };
    }
  },

  getProposals: async (params?: { proker_id?: string; status?: string }): Promise<ApiResponse<HimpunanProposal[]>> => {
    try {
      const res = await apiRequest<HimpunanProposal[]>(API_ENDPOINTS.HIMPUNAN.PROPOSALS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.HIMPUNAN_PROPOSALS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<HimpunanProposal[]>(STORAGE_KEYS.HIMPUNAN_PROPOSALS, mockHimpunanProposals);
    return { success: true, message: 'OK', data: local };
  },

  createProposal: async (data: Partial<HimpunanProposal>): Promise<ApiResponse<HimpunanProposal>> => {
    const newProposal: HimpunanProposal = {
      id: data.id || `prop-${Date.now()}`,
      proker_id: data.proker_id || '',
      proker_nama: data.proker_nama || '',
      nomor_surat: data.nomor_surat || '',
      tanggal_pengajuan: data.tanggal_pengajuan || new Date().toISOString().split('T')[0],
      total_anggaran_proposal: data.total_anggaran_proposal || 0,
      anggaran_per_pos: data.anggaran_per_pos || [],
      sumber_dana: data.sumber_dana || [],
      berkas_proposal_url: data.berkas_proposal_url || '/docs/proposal.pdf',
      status: 'DIAJUKAN',
      nomor_revisi: 0,
      audit_trail: data.audit_trail || [],
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_PROPOSALS, newProposal, mockHimpunanProposals);
    try {
      return await apiRequest<HimpunanProposal>(API_ENDPOINTS.HIMPUNAN.PROPOSAL_CREATE, {
        method: 'POST',
        body: newProposal,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'Proposal diajukan ke Kaprodi', data: newProposal };
    }
  },

  verifyProposalByKaprodi: async (
    id: string,
    payload: { action: 'APPROVE' | 'REVISE' | 'REJECT'; catatan?: string; kaprodi_nama?: string }
  ): Promise<ApiResponse<HimpunanProposal>> => {
    const statusMap = { APPROVE: 'DISETUJUI', REVISE: 'PERLU_REVISI', REJECT: 'DITOLAK' } as const;
    const updated = storageSync.update(
      STORAGE_KEYS.HIMPUNAN_PROPOSALS,
      id,
      {
        status: statusMap[payload.action],
        catatan_kaprodi: payload.catatan,
        disetujui_kaprodi_at: new Date().toISOString(),
      },
      mockHimpunanProposals
    );
    try {
      return await apiRequest<HimpunanProposal>(API_ENDPOINTS.HIMPUNAN.PROPOSAL_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((p) => p.id === id) || updated[0];
      return { success: true, message: 'Keputusan Kaprodi disimpan', data: found };
    }
  },

  getLpjs: async (params?: { proker_id?: string; status?: string }): Promise<ApiResponse<HimpunanLpj[]>> => {
    try {
      const res = await apiRequest<HimpunanLpj[]>(API_ENDPOINTS.HIMPUNAN.LPJS, { params });
      if (res.data && Array.isArray(res.data)) {
        storageSync.set(STORAGE_KEYS.HIMPUNAN_LPJS, res.data);
        return res;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    const local = storageSync.get<HimpunanLpj[]>(STORAGE_KEYS.HIMPUNAN_LPJS, mockHimpunanLpjs);
    return { success: true, message: 'OK', data: local };
  },

  createLpj: async (data: Partial<HimpunanLpj>): Promise<ApiResponse<HimpunanLpj>> => {
    const newLpj: HimpunanLpj = {
      id: data.id || `lpj-${Date.now()}`,
      proker_id: data.proker_id || '',
      proposal_id: data.proposal_id || '',
      proker_nama: data.proker_nama || '',
      tanggal_pelaksanaan_mulai: data.tanggal_pelaksanaan_mulai || new Date().toISOString().split('T')[0],
      tanggal_pelaksanaan_selesai: data.tanggal_pelaksanaan_selesai || new Date().toISOString().split('T')[0],
      jumlah_peserta_realisasi: data.jumlah_peserta_realisasi || 0,
      capaian_indikator: data.capaian_indikator || '',
      total_biaya_realisasi: data.total_biaya_realisasi || 0,
      total_dana_diterima: data.total_dana_diterima || 0,
      anggaran_per_pos: data.anggaran_per_pos || [],
      sumber_dana: data.sumber_dana || [],
      berkas_lpj_url: data.berkas_lpj_url || '/docs/lpj.pdf',
      bukti_kuitansi_count: data.bukti_kuitansi_count || 0,
      tanggal_pengumpulan: data.tanggal_pengumpulan || new Date().toISOString().split('T')[0],
      tenggat_pengumpulan: data.tenggat_pengumpulan || new Date().toISOString().split('T')[0],
      hari_keterlambatan: data.hari_keterlambatan || 0,
      status: 'DIAJUKAN',
      nomor_revisi: 0,
      audit_trail: data.audit_trail || [],
      created_at: new Date().toISOString(),
    };
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_LPJS, newLpj, mockHimpunanLpjs);
    try {
      return await apiRequest<HimpunanLpj>(API_ENDPOINTS.HIMPUNAN.LPJ_CREATE, {
        method: 'POST',
        body: newLpj,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      return { success: true, message: 'LPJ diajukan ke Kaprodi', data: newLpj };
    }
  },

  verifyLpjByKaprodi: async (
    id: string,
    payload: { action: 'APPROVE' | 'REVISE' | 'REJECT'; catatan?: string; kaprodi_nama?: string }
  ): Promise<ApiResponse<HimpunanLpj>> => {
    const statusMap = { APPROVE: 'DISETUJUI', REVISE: 'PERLU_REVISI', REJECT: 'DITOLAK' } as const;
    const updated = storageSync.update(
      STORAGE_KEYS.HIMPUNAN_LPJS,
      id,
      {
        status: statusMap[payload.action],
        catatan_kaprodi: payload.catatan,
        disetujui_kaprodi_at: new Date().toISOString(),
      },
      mockHimpunanLpjs
    );
    try {
      return await apiRequest<HimpunanLpj>(API_ENDPOINTS.HIMPUNAN.LPJ_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
      const found = updated.find((l) => l.id === id) || updated[0];
      return { success: true, message: 'Pengesahan LPJ Kaprodi disimpan', data: found };
    }
  },

  getAnalysis: async (): Promise<ApiResponse<HimpunanDeviationReport[]>> => {
    try {
      const res = await apiRequest<HimpunanDeviationReport[]>(API_ENDPOINTS.HIMPUNAN.ANALYSIS);
      if (res.data && Array.isArray(res.data)) return res;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) throw err;
    }
    return { success: true, message: 'OK', data: mockHimpunanDeviationReports };
  },
};
