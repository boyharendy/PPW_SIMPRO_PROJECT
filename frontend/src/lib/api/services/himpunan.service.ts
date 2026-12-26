import { apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import { isDemoMode, localResponse } from '../demo-mode';
import { storageSync, STORAGE_KEYS } from '@/lib/storage-sync';
import {
  mockHimpunanProkers,
  mockHimpunanProposals,
  mockHimpunanLpjs,
  mockHimpunanDeviationReports,
} from '@/lib/mock-data';
import { formatDateShort, formatRupiah, getStatusLabel } from '@/lib/utils';
import type { ApiResponse } from '@/lib/types/api';
import type {
  HimpunanProker,
  HimpunanProposal,
  HimpunanLpj,
  HimpunanDeviationReport,
  HimpunanBudgetLine,
  HimpunanFundingSource,
  HimpunanAuditLog,
} from '@/lib/types';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeBudgetLines(lines?: HimpunanBudgetLine[]): HimpunanBudgetLine[] {
  return Array.isArray(lines) ? lines : [];
}

function normalizeFundingSources(sources?: HimpunanFundingSource[]): HimpunanFundingSource[] {
  return Array.isArray(sources) ? sources : [];
}

function migrateLegacyStatus(status?: string): HimpunanProposal['status'] {
  if (!status || status === 'DISETUJUI_PEMBINA') return 'DIAJUKAN';
  if (status === 'PERLU_REVISI' || status === 'DISETUJUI' || status === 'DITOLAK' || status === 'DIAJUKAN') {
    return status;
  }
  return 'DIAJUKAN';
}

function normalizeProker(item: Partial<HimpunanProker>, fallbackList: HimpunanProker[]): HimpunanProker {
  const match = fallbackList.find(
    (f) => f.id === item.id || (item.nama_kegiatan && f.nama_kegiatan.toLowerCase() === item.nama_kegiatan.toLowerCase())
  );
  const anggaranPerPos = normalizeBudgetLines(
    item.anggaran_per_pos && item.anggaran_per_pos.length > 0 ? item.anggaran_per_pos : match?.anggaran_per_pos
  );
  const sumberDana = normalizeFundingSources(
    item.sumber_dana && item.sumber_dana.length > 0 ? item.sumber_dana : match?.sumber_dana
  );

  return {
    id: match && (!item.anggaran_per_pos || item.anggaran_per_pos.length === 0) ? match.id : item.id || generateId(),
    nama_kegiatan: item.nama_kegiatan || match?.nama_kegiatan || '',
    tujuan: item.tujuan || match?.tujuan || '',
    indikator_keberhasilan: item.indikator_keberhasilan || match?.indikator_keberhasilan || '',
    periode_kepengurusan: item.periode_kepengurusan || match?.periode_kepengurusan || '2024/2025',
    tanggal_rencana_mulai: item.tanggal_rencana_mulai || match?.tanggal_rencana_mulai || '',
    tanggal_rencana_selesai: item.tanggal_rencana_selesai || match?.tanggal_rencana_selesai || '',
    total_anggaran_rencana: item.total_anggaran_rencana ?? match?.total_anggaran_rencana ?? 0,
    anggaran_per_pos: anggaranPerPos,
    sumber_dana: sumberDana,
    status: item.status || match?.status || 'TERDAFTAR',
    created_at: item.created_at || match?.created_at || new Date().toISOString(),
  };
}

function normalizeProposal(
  item: Partial<HimpunanProposal>,
  prokers: HimpunanProker[],
  fallbackList: HimpunanProposal[]
): HimpunanProposal {
  const match = fallbackList.find((f) => f.id === item.id);
  const proker = prokers.find((p) => p.id === (item.proker_id || match?.proker_id));

  return {
    id: item.id || generateId(),
    proker_id: item.proker_id || match?.proker_id || '',
    proker_nama: item.proker_nama || proker?.nama_kegiatan || match?.proker_nama || 'Program Kerja',
    nomor_surat: item.nomor_surat || match?.nomor_surat || '',
    tanggal_pengajuan: item.tanggal_pengajuan || match?.tanggal_pengajuan || new Date().toISOString().split('T')[0],
    total_anggaran_proposal: item.total_anggaran_proposal ?? match?.total_anggaran_proposal ?? 0,
    anggaran_per_pos: normalizeBudgetLines(
      item.anggaran_per_pos && item.anggaran_per_pos.length > 0
        ? item.anggaran_per_pos
        : match?.anggaran_per_pos || proker?.anggaran_per_pos
    ),
    sumber_dana: normalizeFundingSources(
      item.sumber_dana && item.sumber_dana.length > 0
        ? item.sumber_dana
        : match?.sumber_dana || proker?.sumber_dana
    ),
    berkas_proposal_url: item.berkas_proposal_url || match?.berkas_proposal_url || '/docs/proposal-kegiatan.pdf',
    status: migrateLegacyStatus(item.status || match?.status),
    catatan_kaprodi: item.catatan_kaprodi ?? match?.catatan_kaprodi,
    catatan_pembina: item.catatan_pembina ?? match?.catatan_pembina,
    disetujui_kaprodi_at: item.disetujui_kaprodi_at ?? match?.disetujui_kaprodi_at,
    diverifikasi_pembina_at: item.diverifikasi_pembina_at ?? match?.diverifikasi_pembina_at,
    nomor_revisi: item.nomor_revisi ?? match?.nomor_revisi ?? 0,
    audit_trail: Array.isArray(item.audit_trail) ? item.audit_trail : match?.audit_trail || [],
    created_at: item.created_at || match?.created_at || new Date().toISOString(),
  };
}

function normalizeLpj(
  item: Partial<HimpunanLpj>,
  prokers: HimpunanProker[],
  fallbackList: HimpunanLpj[]
): HimpunanLpj {
  const match = fallbackList.find((f) => f.id === item.id);
  const proker = prokers.find((p) => p.id === (item.proker_id || match?.proker_id));

  return {
    id: item.id || generateId(),
    proker_id: item.proker_id || match?.proker_id || '',
    proposal_id: item.proposal_id || match?.proposal_id || '',
    proker_nama: item.proker_nama || proker?.nama_kegiatan || match?.proker_nama || 'Program Kerja',
    tanggal_pelaksanaan_mulai: item.tanggal_pelaksanaan_mulai || match?.tanggal_pelaksanaan_mulai || '',
    tanggal_pelaksanaan_selesai: item.tanggal_pelaksanaan_selesai || match?.tanggal_pelaksanaan_selesai || '',
    jumlah_peserta_realisasi: item.jumlah_peserta_realisasi ?? match?.jumlah_peserta_realisasi ?? 0,
    capaian_indikator: item.capaian_indikator || match?.capaian_indikator || '',
    total_biaya_realisasi: item.total_biaya_realisasi ?? match?.total_biaya_realisasi ?? 0,
    total_dana_diterima: item.total_dana_diterima ?? match?.total_dana_diterima ?? 0,
    anggaran_per_pos: normalizeBudgetLines(
      item.anggaran_per_pos && item.anggaran_per_pos.length > 0
        ? item.anggaran_per_pos
        : match?.anggaran_per_pos || proker?.anggaran_per_pos
    ),
    sumber_dana: normalizeFundingSources(
      item.sumber_dana && item.sumber_dana.length > 0
        ? item.sumber_dana
        : match?.sumber_dana || proker?.sumber_dana
    ),
    berkas_lpj_url: item.berkas_lpj_url || match?.berkas_lpj_url || '/docs/lpj-kegiatan-final.pdf',
    bukti_kuitansi_count: item.bukti_kuitansi_count ?? match?.bukti_kuitansi_count ?? 0,
    tanggal_pengumpulan: item.tanggal_pengumpulan || match?.tanggal_pengumpulan || new Date().toISOString().split('T')[0],
    tenggat_pengumpulan: item.tenggat_pengumpulan || match?.tenggat_pengumpulan || new Date().toISOString().split('T')[0],
    hari_keterlambatan: item.hari_keterlambatan ?? match?.hari_keterlambatan ?? 0,
    status: migrateLegacyStatus(item.status || match?.status),
    catatan_kaprodi: item.catatan_kaprodi ?? match?.catatan_kaprodi,
    catatan_pembina: item.catatan_pembina ?? match?.catatan_pembina,
    disetujui_kaprodi_at: item.disetujui_kaprodi_at ?? match?.disetujui_kaprodi_at,
    diverifikasi_pembina_at: item.diverifikasi_pembina_at ?? match?.diverifikasi_pembina_at,
    nomor_revisi: item.nomor_revisi ?? match?.nomor_revisi ?? 0,
    audit_trail: Array.isArray(item.audit_trail) ? item.audit_trail : match?.audit_trail || [],
    created_at: item.created_at || match?.created_at || new Date().toISOString(),
  };
}

// Pengajuan yang masih berjalan atau sudah sah menghalangi pengajuan baru.
const isActiveSubmission = (status: string) => ['DIAJUKAN', 'PERLU_REVISI', 'DISETUJUI'].includes(status);

function getLocalProkers(): HimpunanProker[] {
  const raw = storageSync.get<HimpunanProker[]>(STORAGE_KEYS.HIMPUNAN_PROKERS, mockHimpunanProkers);
  return raw.map((item) => normalizeProker(item, mockHimpunanProkers));
}

function getLocalProposals(prokers?: HimpunanProker[]): HimpunanProposal[] {
  const prokerList = prokers || getLocalProkers();
  const raw = storageSync.get<HimpunanProposal[]>(STORAGE_KEYS.HIMPUNAN_PROPOSALS, mockHimpunanProposals);
  return raw.map((item) => normalizeProposal(item, prokerList, mockHimpunanProposals));
}

function getLocalLpjs(prokers?: HimpunanProker[]): HimpunanLpj[] {
  const prokerList = prokers || getLocalProkers();
  const raw = storageSync.get<HimpunanLpj[]>(STORAGE_KEYS.HIMPUNAN_LPJS, mockHimpunanLpjs);
  return raw.map((item) => normalizeLpj(item, prokerList, mockHimpunanLpjs));
}

function syncProkerAfterProposalChange(
  prokerId: string,
  nextStatus: HimpunanProker['status'],
  budgetLines?: HimpunanBudgetLine[],
  fundingSources?: HimpunanFundingSource[]
): void {
  const prokers = getLocalProkers();
  const updated = prokers.map((pr) => {
    if (pr.id !== prokerId) return pr;
    return {
      ...pr,
      status: nextStatus,
      anggaran_per_pos: budgetLines && budgetLines.length > 0 ? budgetLines : pr.anggaran_per_pos,
      sumber_dana: fundingSources && fundingSources.length > 0 ? fundingSources : pr.sumber_dana,
    };
  });
  storageSync.set(STORAGE_KEYS.HIMPUNAN_PROKERS, updated);
}

function syncProkerAfterLpjChange(
  prokerId: string,
  nextStatus: HimpunanProker['status'],
  budgetLines?: HimpunanBudgetLine[],
  fundingSources?: HimpunanFundingSource[]
): void {
  const prokers = getLocalProkers();
  const updated = prokers.map((pr) => {
    if (pr.id !== prokerId) return pr;
    return {
      ...pr,
      status: nextStatus,
      anggaran_per_pos: budgetLines && budgetLines.length > 0 ? budgetLines : pr.anggaran_per_pos,
      sumber_dana: fundingSources && fundingSources.length > 0 ? fundingSources : pr.sumber_dana,
    };
  });
  storageSync.set(STORAGE_KEYS.HIMPUNAN_PROKERS, updated);
}

function diffDays(dateA?: string, dateB?: string): number {
  if (!dateA || !dateB) return 0;
  const a = new Date(dateA);
  const b = new Date(dateB);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export const himpunanService = {
  // Mode demo (tanpa token): data di localStorage. Mode login: hanya backend;
  // error backend diteruskan ke pemanggil (tidak dicampur data lokal).
  getProkers: async (params?: { periode?: string; status?: string }): Promise<ApiResponse<HimpunanProker[]>> => {
    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanProker[]>(API_ENDPOINTS.HIMPUNAN.PROKERS, { params });
      const list = Array.isArray(res.data) ? res.data : [];
      return { ...res, data: list.map((item) => normalizeProker(item, [])) };
    }
    const local = getLocalProkers();
    const filtered = local.filter((p) => {
      if (params?.periode && params.periode !== 'ALL' && p.periode_kepengurusan !== params.periode) return false;
      if (params?.status && params.status !== 'ALL' && p.status !== params.status) return false;
      return true;
    });
    return { success: true, message: 'OK', data: filtered };
  },

  createProker: async (data: Partial<HimpunanProker>): Promise<ApiResponse<HimpunanProker>> => {
    const newProker: HimpunanProker = {
      id: data.id || generateId(),
      nama_kegiatan: data.nama_kegiatan || '',
      tujuan: data.tujuan || '',
      indikator_keberhasilan: data.indikator_keberhasilan || '',
      periode_kepengurusan: data.periode_kepengurusan || '2024/2025',
      tanggal_rencana_mulai: data.tanggal_rencana_mulai || new Date().toISOString().split('T')[0],
      tanggal_rencana_selesai: data.tanggal_rencana_selesai || new Date().toISOString().split('T')[0],
      total_anggaran_rencana: data.total_anggaran_rencana || 0,
      anggaran_per_pos: normalizeBudgetLines(data.anggaran_per_pos),
      sumber_dana: normalizeFundingSources(data.sumber_dana),
      status: data.status || 'TERDAFTAR',
      created_at: new Date().toISOString(),
    };
    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanProker>(API_ENDPOINTS.HIMPUNAN.PROKER_CREATE, {
        method: 'POST',
        body: newProker,
      });
      return { ...res, data: normalizeProker(res.data ?? newProker, [newProker]) };
    }
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_PROKERS, newProker, mockHimpunanProkers);
    return localResponse(newProker, 'Mode demo: proker disimpan lokal');
  },

  getProposals: async (params?: { proker_id?: string; status?: string }): Promise<ApiResponse<HimpunanProposal[]>> => {
    if (!isDemoMode()) {
      const [res, prokerRes] = await Promise.all([
        apiRequest<HimpunanProposal[]>(API_ENDPOINTS.HIMPUNAN.PROPOSALS, { params }),
        himpunanService.getProkers(),
      ]);
      const list = Array.isArray(res.data) ? res.data : [];
      return { ...res, data: list.map((item) => normalizeProposal(item, prokerRes.data, [])) };
    }
    const prokers = getLocalProkers();
    const local = getLocalProposals(prokers);
    const filtered = local.filter((p) => {
      if (params?.proker_id && p.proker_id !== params.proker_id) return false;
      if (params?.status && params.status !== 'ALL' && p.status !== params.status) return false;
      return true;
    });
    return { success: true, message: 'OK', data: filtered };
  },

  createProposal: async (data: Partial<HimpunanProposal>): Promise<ApiResponse<HimpunanProposal>> => {
    const prokers = isDemoMode() ? getLocalProkers() : [];
    const linkedProker = prokers.find((p) => p.id === data.proker_id);
    const nowIso = new Date().toISOString();

    const newProposal: HimpunanProposal = {
      id: data.id || generateId(),
      proker_id: data.proker_id || '',
      proker_nama: data.proker_nama || linkedProker?.nama_kegiatan || 'Program Kerja',
      nomor_surat: data.nomor_surat || '',
      tanggal_pengajuan: data.tanggal_pengajuan || nowIso.split('T')[0],
      total_anggaran_proposal: data.total_anggaran_proposal || 0,
      anggaran_per_pos: normalizeBudgetLines(data.anggaran_per_pos || linkedProker?.anggaran_per_pos),
      sumber_dana: normalizeFundingSources(data.sumber_dana || linkedProker?.sumber_dana),
      berkas_proposal_url: data.berkas_proposal_url || '/docs/proposal.pdf',
      status: 'DIAJUKAN',
      nomor_revisi: data.nomor_revisi ?? 0,
      audit_trail: data.audit_trail && data.audit_trail.length > 0
        ? data.audit_trail
        : [
            {
              id: `aud-${Date.now()}`,
              waktu: nowIso,
              aktor: 'Pengurus Himpunan',
              peran: 'PENGURUS_HIMPUNAN',
              aksi: 'PENGAJUAN',
              status_sebelum: 'DRAF',
              status_sesudah: 'DIAJUKAN',
              catatan: 'Pengajuan proposal baru terstruktur oleh Pengurus Himpunan.',
            },
          ],
      created_at: nowIso,
    };

    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanProposal>(API_ENDPOINTS.HIMPUNAN.PROPOSAL_CREATE, {
        method: 'POST',
        body: newProposal,
      });
      return { ...res, data: normalizeProposal(res.data ?? newProposal, [], [newProposal]) };
    }

    // Sama dengan backend: satu proposal aktif per proker, dan proker selesai tidak bisa diajukan lagi.
    if (linkedProker?.status === 'SELESAI') throw new Error('Program kerja ini sudah selesai.');
    const activeProposal = getLocalProposals().find(
      (p) => p.proker_id === newProposal.proker_id && isActiveSubmission(p.status)
    );
    if (activeProposal) {
      throw new Error(`Proker ini sudah memiliki proposal ${activeProposal.nomor_surat} (${getStatusLabel(activeProposal.status)}).`);
    }
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_PROPOSALS, newProposal, mockHimpunanProposals);
    syncProkerAfterProposalChange(
      newProposal.proker_id,
      'PROPOSAL_DIAJUKAN',
      newProposal.anggaran_per_pos,
      newProposal.sumber_dana
    );
    return localResponse(newProposal, 'Mode demo: proposal disimpan lokal');
  },

  reviseProposal: async (
    id: string,
    payload: {
      total_anggaran_proposal: number;
      anggaran_per_pos: HimpunanBudgetLine[];
      sumber_dana: HimpunanFundingSource[];
      berkas_proposal_url?: string;
      catatan_pengurus: string;
      aktor_nama?: string;
      aktor_peran?: string;
    }
  ): Promise<ApiResponse<HimpunanProposal>> => {
    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanProposal>(API_ENDPOINTS.HIMPUNAN.PROPOSAL_REVISE(id), {
        method: 'PUT',
        body: payload,
      });
      return { ...res, data: normalizeProposal(res.data, [], []) };
    }
    const prokers = getLocalProkers();
    const proposals = getLocalProposals(prokers);
    const existing = proposals.find((p) => p.id === id);
    if (!existing) {
      throw new Error('Proposal tidak ditemukan.');
    }

    const nowIso = new Date().toISOString();
    const nextRevNum = (existing.nomor_revisi || 0) + 1;
    const revisionAudit: HimpunanAuditLog = {
      id: `aud-${Date.now()}`,
      waktu: nowIso,
      aktor: payload.aktor_nama || 'Pengurus Himpunan',
      peran: payload.aktor_peran || 'PENGURUS_HIMPUNAN',
      aksi: 'REVISI_PENGAJUAN',
      status_sebelum: existing.status,
      status_sesudah: 'DIAJUKAN',
      catatan: payload.catatan_pengurus || `Pengajuan perbaikan/revisi proposal ke-${nextRevNum}.`,
    };

    const revised: HimpunanProposal = {
      ...existing,
      total_anggaran_proposal: payload.total_anggaran_proposal,
      anggaran_per_pos: normalizeBudgetLines(payload.anggaran_per_pos),
      sumber_dana: normalizeFundingSources(payload.sumber_dana),
      berkas_proposal_url: payload.berkas_proposal_url || existing.berkas_proposal_url,
      status: 'DIAJUKAN',
      nomor_revisi: nextRevNum,
      audit_trail: [...(existing.audit_trail || []), revisionAudit],
    };

    storageSync.update(STORAGE_KEYS.HIMPUNAN_PROPOSALS, id, revised, mockHimpunanProposals);
    syncProkerAfterProposalChange(
      revised.proker_id,
      'PROPOSAL_DIAJUKAN',
      revised.anggaran_per_pos,
      revised.sumber_dana
    );

    return {
      success: true,
      message: `Perbaikan proposal (Revisi ke-${nextRevNum}) berhasil dikirim ulang ke Kaprodi.`,
      data: revised,
    };
  },

  verifyProposalByKaprodi: async (
    id: string,
    payload: { action: 'APPROVE' | 'REVISE' | 'REJECT'; catatan?: string; kaprodi_nama?: string }
  ): Promise<ApiResponse<HimpunanProposal>> => {
    const statusMap = { APPROVE: 'DISETUJUI', REVISE: 'PERLU_REVISI', REJECT: 'DITOLAK' } as const;
    const aksiMap = { APPROVE: 'PENGESAHAN_KAPRODI', REVISE: 'PERMINTAAN_REVISI', REJECT: 'PENOLAKAN' } as const;
    const prokerStatusMap = {
      APPROVE: 'PROPOSAL_DISETUJUI',
      REVISE: 'PROPOSAL_DIAJUKAN',
      REJECT: 'TERDAFTAR',
    } as const;

    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanProposal>(API_ENDPOINTS.HIMPUNAN.PROPOSAL_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
      return { ...res, data: normalizeProposal(res.data, [], []) };
    }

    const prokers = getLocalProkers();
    const proposals = getLocalProposals(prokers);
    const existing = proposals.find((p) => p.id === id);
    if (!existing) throw new Error('Proposal tidak ditemukan.');
    if (existing.status !== 'DIAJUKAN') throw new Error('Proposal ini sudah diputus Kaprodi.');
    const nowIso = new Date().toISOString();
    const newStatus = statusMap[payload.action];
    const actorName = payload.kaprodi_nama || 'Dr. Ahmad Fauzi, M.T. (Kaprodi)';

    const auditEntry: HimpunanAuditLog = {
      id: `audit-${Date.now()}`,
      waktu: nowIso,
      aktor: actorName,
      peran: 'KAPRODI',
      aksi: aksiMap[payload.action],
      status_sebelum: existing?.status || 'DIAJUKAN',
      status_sesudah: newStatus,
      catatan: payload.catatan || (payload.action === 'APPROVE' ? 'Disetujui dan disahkan oleh Kaprodi.' : '-'),
    };

    const nextRev =
      payload.action === 'REVISE' ? (existing?.nomor_revisi || 0) + 1 : (existing?.nomor_revisi ?? 0);

    const updated = storageSync.update<HimpunanProposal>(
      STORAGE_KEYS.HIMPUNAN_PROPOSALS,
      id,
      {
        status: newStatus,
        catatan_kaprodi: payload.catatan || existing?.catatan_kaprodi,
        disetujui_kaprodi_at: nowIso,
        nomor_revisi: nextRev,
        audit_trail: [...(existing?.audit_trail || []), auditEntry],
      },
      mockHimpunanProposals
    );

    if (existing.proker_id) {
      syncProkerAfterProposalChange(
        existing.proker_id,
        prokerStatusMap[payload.action],
        existing.anggaran_per_pos,
        existing.sumber_dana
      );
    }

    const found = updated.find((p) => p.id === id) as HimpunanProposal;
    return localResponse(normalizeProposal(found, prokers, mockHimpunanProposals), 'Mode demo: keputusan Kaprodi disimpan lokal');
  },

  getLpjs: async (params?: { proker_id?: string; status?: string }): Promise<ApiResponse<HimpunanLpj[]>> => {
    if (!isDemoMode()) {
      const [res, prokerRes] = await Promise.all([
        apiRequest<HimpunanLpj[]>(API_ENDPOINTS.HIMPUNAN.LPJS, { params }),
        himpunanService.getProkers(),
      ]);
      const list = Array.isArray(res.data) ? res.data : [];
      return { ...res, data: list.map((item) => normalizeLpj(item, prokerRes.data, [])) };
    }
    const prokers = getLocalProkers();
    const local = getLocalLpjs(prokers);
    const filtered = local.filter((l) => {
      if (params?.proker_id && l.proker_id !== params.proker_id) return false;
      if (params?.status && params.status !== 'ALL' && l.status !== params.status) return false;
      return true;
    });
    return { success: true, message: 'OK', data: filtered };
  },

  createLpj: async (data: Partial<HimpunanLpj>): Promise<ApiResponse<HimpunanLpj>> => {
    const prokers = isDemoMode() ? getLocalProkers() : [];
    const linkedProker = prokers.find((p) => p.id === data.proker_id);
    const nowIso = new Date().toISOString();

    const newLpj: HimpunanLpj = {
      id: data.id || generateId(),
      proker_id: data.proker_id || '',
      proposal_id: data.proposal_id || '',
      proker_nama: data.proker_nama || linkedProker?.nama_kegiatan || 'Program Kerja',
      tanggal_pelaksanaan_mulai: data.tanggal_pelaksanaan_mulai || nowIso.split('T')[0],
      tanggal_pelaksanaan_selesai: data.tanggal_pelaksanaan_selesai || nowIso.split('T')[0],
      jumlah_peserta_realisasi: data.jumlah_peserta_realisasi || 0,
      capaian_indikator: data.capaian_indikator || '',
      total_biaya_realisasi: data.total_biaya_realisasi || 0,
      total_dana_diterima: data.total_dana_diterima || 0,
      anggaran_per_pos: normalizeBudgetLines(data.anggaran_per_pos || linkedProker?.anggaran_per_pos),
      sumber_dana: normalizeFundingSources(data.sumber_dana || linkedProker?.sumber_dana),
      berkas_lpj_url: data.berkas_lpj_url || '/docs/lpj.pdf',
      bukti_kuitansi_count: data.bukti_kuitansi_count || 0,
      tanggal_pengumpulan: data.tanggal_pengumpulan || nowIso.split('T')[0],
      tenggat_pengumpulan: data.tenggat_pengumpulan || nowIso.split('T')[0],
      hari_keterlambatan: data.hari_keterlambatan || 0,
      status: 'DIAJUKAN',
      nomor_revisi: data.nomor_revisi ?? 0,
      audit_trail: data.audit_trail && data.audit_trail.length > 0
        ? data.audit_trail
        : [
            {
              id: `aud-${Date.now()}`,
              waktu: nowIso,
              aktor: 'Pengurus Himpunan',
              peran: 'PENGURUS_HIMPUNAN',
              aksi: 'PENGAJUAN_LPJ',
              status_sebelum: 'DRAF',
              status_sesudah: 'DIAJUKAN',
              catatan: 'Pengajuan LPJ oleh Pengurus Himpunan.',
            },
          ],
      created_at: nowIso,
    };

    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanLpj>(API_ENDPOINTS.HIMPUNAN.LPJ_CREATE, {
        method: 'POST',
        body: newLpj,
      });
      return { ...res, data: normalizeLpj(res.data ?? newLpj, [], [newLpj]) };
    }

    // Sama dengan backend: LPJ hanya untuk proposal yang disetujui dan belum punya LPJ aktif.
    const sourceProposal = getLocalProposals().find((p) => p.id === newLpj.proposal_id);
    if (!sourceProposal || sourceProposal.status !== 'DISETUJUI') {
      throw new Error('LPJ hanya dapat diajukan untuk proposal yang sudah disetujui Kaprodi.');
    }
    if (getLocalLpjs().some((l) => l.proposal_id === newLpj.proposal_id && isActiveSubmission(l.status))) {
      throw new Error('Proposal ini sudah memiliki LPJ yang sedang diproses atau sudah disahkan.');
    }
    storageSync.prepend(STORAGE_KEYS.HIMPUNAN_LPJS, newLpj, mockHimpunanLpjs);
    syncProkerAfterLpjChange(
      newLpj.proker_id,
      'LPJ_DIAJUKAN',
      newLpj.anggaran_per_pos,
      newLpj.sumber_dana
    );
    return localResponse(newLpj, 'Mode demo: LPJ disimpan lokal');
  },

  reviseLpj: async (
    id: string,
    payload: {
      total_biaya_realisasi: number;
      total_dana_diterima: number;
      anggaran_per_pos: HimpunanBudgetLine[];
      sumber_dana: HimpunanFundingSource[];
      bukti_kuitansi_count: number;
      berkas_lpj_url?: string;
      catatan_pengurus: string;
      aktor_nama?: string;
      aktor_peran?: string;
    }
  ): Promise<ApiResponse<HimpunanLpj>> => {
    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanLpj>(API_ENDPOINTS.HIMPUNAN.LPJ_REVISE(id), {
        method: 'PUT',
        body: payload,
      });
      return { ...res, data: normalizeLpj(res.data, [], []) };
    }
    const prokers = getLocalProkers();
    const lpjs = getLocalLpjs(prokers);
    const existing = lpjs.find((l) => l.id === id);
    if (!existing) {
      throw new Error('LPJ tidak ditemukan.');
    }

    const nowIso = new Date().toISOString();
    const nextRevNum = (existing.nomor_revisi || 0) + 1;
    const revisionAudit: HimpunanAuditLog = {
      id: `aud-${Date.now()}`,
      waktu: nowIso,
      aktor: payload.aktor_nama || 'Pengurus Himpunan',
      peran: payload.aktor_peran || 'PENGURUS_HIMPUNAN',
      aksi: 'REVISI_PENGAJUAN',
      status_sebelum: existing.status,
      status_sesudah: 'DIAJUKAN',
      catatan: payload.catatan_pengurus || `Pengajuan perbaikan/revisi LPJ ke-${nextRevNum}.`,
    };

    const revised: HimpunanLpj = {
      ...existing,
      total_biaya_realisasi: payload.total_biaya_realisasi,
      total_dana_diterima: payload.total_dana_diterima,
      anggaran_per_pos: normalizeBudgetLines(payload.anggaran_per_pos),
      sumber_dana: normalizeFundingSources(payload.sumber_dana),
      bukti_kuitansi_count: payload.bukti_kuitansi_count,
      berkas_lpj_url: payload.berkas_lpj_url || existing.berkas_lpj_url,
      status: 'DIAJUKAN',
      nomor_revisi: nextRevNum,
      audit_trail: [...(existing.audit_trail || []), revisionAudit],
    };

    storageSync.update(STORAGE_KEYS.HIMPUNAN_LPJS, id, revised, mockHimpunanLpjs);
    syncProkerAfterLpjChange(
      revised.proker_id,
      'LPJ_DIAJUKAN',
      revised.anggaran_per_pos,
      revised.sumber_dana
    );

    return {
      success: true,
      message: `Perbaikan LPJ (Revisi ke-${nextRevNum}) berhasil dikirim ulang ke Kaprodi.`,
      data: revised,
    };
  },

  verifyLpjByKaprodi: async (
    id: string,
    payload: { action: 'APPROVE' | 'REVISE' | 'REJECT'; catatan?: string; kaprodi_nama?: string }
  ): Promise<ApiResponse<HimpunanLpj>> => {
    const statusMap = { APPROVE: 'DISETUJUI', REVISE: 'PERLU_REVISI', REJECT: 'DITOLAK' } as const;
    const aksiMap = { APPROVE: 'PENGESAHAN_LPJ_KAPRODI', REVISE: 'PERMINTAAN_REVISI_LPJ', REJECT: 'PENOLAKAN_LPJ' } as const;
    const prokerStatusMap = {
      APPROVE: 'SELESAI',
      REVISE: 'LPJ_DIAJUKAN',
      REJECT: 'PROPOSAL_DISETUJUI',
    } as const;

    if (!isDemoMode()) {
      const res = await apiRequest<HimpunanLpj>(API_ENDPOINTS.HIMPUNAN.LPJ_VERIFY(id), {
        method: 'POST',
        body: payload,
      });
      return { ...res, data: normalizeLpj(res.data, [], []) };
    }

    const prokers = getLocalProkers();
    const lpjs = getLocalLpjs(prokers);
    const existing = lpjs.find((l) => l.id === id);
    if (!existing) throw new Error('LPJ tidak ditemukan.');
    if (existing.status !== 'DIAJUKAN') throw new Error('LPJ ini sudah diputus Kaprodi.');
    const nowIso = new Date().toISOString();
    const newStatus = statusMap[payload.action];
    const actorName = payload.kaprodi_nama || 'Dr. Ahmad Fauzi, M.T. (Kaprodi)';

    const auditEntry: HimpunanAuditLog = {
      id: `audit-${Date.now()}`,
      waktu: nowIso,
      aktor: actorName,
      peran: 'KAPRODI',
      aksi: aksiMap[payload.action],
      status_sebelum: existing?.status || 'DIAJUKAN',
      status_sesudah: newStatus,
      catatan: payload.catatan || (payload.action === 'APPROVE' ? 'LPJ telah diperiksa dan disahkan oleh Kaprodi.' : '-'),
    };

    const nextRev =
      payload.action === 'REVISE' ? (existing?.nomor_revisi || 0) + 1 : (existing?.nomor_revisi ?? 0);

    const updated = storageSync.update<HimpunanLpj>(
      STORAGE_KEYS.HIMPUNAN_LPJS,
      id,
      {
        status: newStatus,
        catatan_kaprodi: payload.catatan || existing?.catatan_kaprodi,
        disetujui_kaprodi_at: nowIso,
        nomor_revisi: nextRev,
        audit_trail: [...(existing?.audit_trail || []), auditEntry],
      },
      mockHimpunanLpjs
    );

    if (existing.proker_id) {
      syncProkerAfterLpjChange(
        existing.proker_id,
        prokerStatusMap[payload.action],
        existing.anggaran_per_pos,
        existing.sumber_dana
      );
    }

    const found = updated.find((l) => l.id === id) as HimpunanLpj;
    return localResponse(normalizeLpj(found, prokers, mockHimpunanLpjs), 'Mode demo: pengesahan LPJ disimpan lokal');
  },

  getSavedReports: (): HimpunanDeviationReport[] => {
    return storageSync.get<HimpunanDeviationReport[]>(
      STORAGE_KEYS.HIMPUNAN_REPORTS,
      mockHimpunanDeviationReports
    );
  },

  saveReportSummary: (
    prokerId: string,
    editedText: string,
    baseReport?: HimpunanDeviationReport
  ): HimpunanDeviationReport[] => {
    const saved = storageSync.get<HimpunanDeviationReport[]>(
      STORAGE_KEYS.HIMPUNAN_REPORTS,
      mockHimpunanDeviationReports
    );
    const exists = saved.some((r) => r.proker_id === prokerId);
    const nextList = exists
      ? saved.map((r) =>
          r.proker_id === prokerId
            ? { ...r, ringkasan_evaluasi_disunting: editedText, is_diterbitkan: true }
            : r
        )
      : [
          ...(baseReport
            ? [{ ...baseReport, ringkasan_evaluasi_disunting: editedText, is_diterbitkan: true }]
            : []),
          ...saved,
        ];
    storageSync.set(STORAGE_KEYS.HIMPUNAN_REPORTS, nextList);
    return nextList;
  },

  buildDeviationReports: (
    prokers: HimpunanProker[],
    proposals: HimpunanProposal[],
    lpjs: HimpunanLpj[],
    savedReports: HimpunanDeviationReport[] = [],
    thresholdPercent = 15
  ): HimpunanDeviationReport[] => {
    return prokers.map((pr) => {
      const prop = proposals.find((p) => p.proker_id === pr.id);
      const lpj = lpjs.find((l) => l.proker_id === pr.id);
      const saved = savedReports.find((r) => r.proker_id === pr.id);

      const anggaranRencana = pr.total_anggaran_rencana || 0;
      const anggaranProposal = prop?.total_anggaran_proposal ?? anggaranRencana;
      const realisasiBiaya = lpj ? lpj.total_biaya_realisasi : 0;
      const devNominal = lpj ? realisasiBiaya - anggaranRencana : 0;
      const devPersen =
        lpj && anggaranRencana > 0 ? Number(((devNominal / anggaranRencana) * 100).toFixed(2)) : 0;
      const isOverThreshold = Boolean(lpj) && Math.abs(devPersen) > thresholdPercent;

      const jadwalRencana =
        pr.tanggal_rencana_mulai === pr.tanggal_rencana_selesai
          ? formatDateShort(pr.tanggal_rencana_mulai)
          : `${formatDateShort(pr.tanggal_rencana_mulai)} – ${formatDateShort(pr.tanggal_rencana_selesai)}`;

      const jadwalRealisasi = lpj
        ? lpj.tanggal_pelaksanaan_mulai === lpj.tanggal_pelaksanaan_selesai
          ? formatDateShort(lpj.tanggal_pelaksanaan_mulai)
          : `${formatDateShort(lpj.tanggal_pelaksanaan_mulai)} – ${formatDateShort(lpj.tanggal_pelaksanaan_selesai)}`
        : 'Belum terlaksana';

      const devJadwalHari = lpj ? diffDays(pr.tanggal_rencana_mulai, lpj.tanggal_pelaksanaan_mulai) : 0;
      const hariTerlambat = lpj?.hari_keterlambatan ?? 0;

      const defaultDraft = lpj
        ? `Draf otomatis sistem untuk "${pr.nama_kegiatan}": Realisasi biaya tercatat ${formatRupiah(realisasiBiaya)} terhadap pagu rencana ${formatRupiah(anggaranRencana)} (deviasi ${devNominal >= 0 ? '+' : ''}${formatRupiah(devNominal)} / ${devPersen >= 0 ? '+' : ''}${devPersen}%). Pergeseran jadwal awal ${devJadwalHari} hari dan keterlambatan pengumpulan LPJ ${hariTerlambat} hari.`
        : `Draf otomatis sistem untuk "${pr.nama_kegiatan}": Kegiatan saat ini berstatus "${pr.status.replace(/_/g, ' ')}" dengan pagu rencana ${formatRupiah(anggaranRencana)}${prop ? ` dan proposal ${prop.nomor_surat} senilai ${formatRupiah(anggaranProposal)}` : ''}. Realisasi LPJ belum tersedia.`;

      return {
        proker_id: pr.id,
        nama_kegiatan: pr.nama_kegiatan,
        anggaran_rencana: anggaranRencana,
        anggaran_proposal: anggaranProposal,
        realisasi_biaya: realisasiBiaya,
        deviasi_anggaran_nominal: devNominal,
        deviasi_anggaran_persen: devPersen,
        jadwal_rencana: jadwalRencana,
        jadwal_realisasi: jadwalRealisasi,
        deviasi_jadwal_hari: devJadwalHari,
        hari_keterlambatan_lpj: hariTerlambat,
        capaian_indikator: lpj?.capaian_indikator || 'Belum ada laporan realisasi capaian indikator (LPJ belum diunggah).',
        is_over_threshold: isOverThreshold,
        ringkasan_evaluasi_draf: saved?.ringkasan_evaluasi_draf || defaultDraft,
        ringkasan_evaluasi_disunting: saved?.ringkasan_evaluasi_disunting,
        is_diterbitkan: saved?.is_diterbitkan ?? false,
      };
    });
  },

  getAnalysis: async (thresholdPercent = 15): Promise<ApiResponse<HimpunanDeviationReport[]>> => {
    const saved = himpunanService.getSavedReports();
    if (!isDemoMode()) {
      const [prokerRes, proposalRes, lpjRes] = await Promise.all([
        himpunanService.getProkers(),
        himpunanService.getProposals(),
        himpunanService.getLpjs(),
      ]);
      return localResponse(
        himpunanService.buildDeviationReports(prokerRes.data, proposalRes.data, lpjRes.data, saved, thresholdPercent),
        'OK'
      );
    }
    const prokers = getLocalProkers();
    const proposals = getLocalProposals(prokers);
    const lpjs = getLocalLpjs(prokers);
    return localResponse(
      himpunanService.buildDeviationReports(prokers, proposals, lpjs, saved, thresholdPercent)
    );
  },
};
