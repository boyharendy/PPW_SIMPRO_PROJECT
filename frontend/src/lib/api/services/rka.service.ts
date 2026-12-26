import { ApiError, apiRequest } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import {
  computeDocumentTotalPagu,
  enrichRkaDocument,
  getDocumentRealizations,
  isRkaWorkingVersionEditable,
  validateRkaForApproval,
} from '@/lib/rka-utils';
import {
  normalizeServerRkaDocument,
  toBackendRkaPayload,
  type ServerRkaDocument,
} from '@/lib/rka-backend-mapper';
import type { ApiResponse, RkaSerapan } from '@/lib/types/api';
import type {
  RkaActivity,
  RkaActivityExecutionStatus,
  RkaAuditEntry,
  RkaDocument,
  RkaRealization,
  RkaVersion,
} from '@/lib/types';

// Dokumen RKA (butir kegiatan, versi, jejak audit) dan realisasinya disimpan di database
// lewat backend. Tidak ada salinan di localStorage, sehingga semua pengguna melihat data
// yang sama. Bila backend gagal, galat diteruskan ke halaman.

type ServerRkaWithState = ServerRkaDocument & { workflow_state?: RkaDocument | null };

interface ServerRealization {
  id: string;
  budget_item_id: string;
  travel_order_id?: string;
  sumber_pencatatan?: string;
  uraian: string;
  nominal: number;
  tanggal_realisasi: string;
  bukti_transaksi_url?: string;
  dicatat_oleh?: string;
  client_state?: Partial<RkaRealization> | null;
  created_at?: string;
}

type RealizationInput = Partial<RkaRealization> & {
  activity_id?: string;
  status_pelaksanaan?: RkaActivityExecutionStatus;
  actorName?: string;
  actorRole?: string;
};

function fromServer(raw: ServerRkaWithState): RkaDocument {
  const status = (raw.status === 'DRAFT' ? 'DRAF' : raw.status) as RkaDocument['status'];
  const wf = raw.workflow_state && typeof raw.workflow_state === 'object' ? raw.workflow_state : null;
  if (!wf) return normalizeServerRkaDocument(raw);
  return {
    ...wf,
    id: raw.id,
    tahun_anggaran: Number(raw.tahun_anggaran) || wf.tahun_anggaran,
    status,
    judul: raw.judul || wf.judul,
    updated_at: raw.updated_at || wf.updated_at,
  };
}

function fromServerRealization(raw: ServerRealization): RkaRealization {
  const extra = raw.client_state && typeof raw.client_state === 'object' ? raw.client_state : {};
  return {
    ...extra,
    id: raw.id,
    rka_budget_item_id: raw.budget_item_id,
    tanggal_realisasi: String(raw.tanggal_realisasi || '').slice(0, 10),
    nominal_realisasi: Number(raw.nominal) || 0,
    uraian: raw.uraian,
    sumber_pencatatan: raw.sumber_pencatatan === 'PERJALANAN_DINAS' ? 'PERJALANAN_DINAS' : 'MANUAL',
    business_trip_id: raw.travel_order_id || extra.business_trip_id,
    bukti_transaksi_url: raw.bukti_transaksi_url || undefined,
    status: extra.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'AKTIF',
    dicatat_oleh: raw.dicatat_oleh || '',
    created_at: raw.created_at || '',
  };
}

async function fetchDoc(tahun: string | number): Promise<RkaDocument | null> {
  try {
    const res = await apiRequest<ServerRkaWithState>(API_ENDPOINTS.RKA.DETAIL(String(tahun)));
    return res.data && res.data.id ? fromServer(res.data) : null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

async function fetchRealizations(tahun: string | number): Promise<RkaRealization[]> {
  try {
    const res = await apiRequest<ServerRealization[]>(API_ENDPOINTS.RKA.REALIZATIONS(String(tahun)));
    return Array.isArray(res.data) ? res.data.map(fromServerRealization) : [];
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return [];
    throw err;
  }
}

async function enrich(doc: RkaDocument): Promise<RkaDocument> {
  return enrichRkaDocument(doc, await fetchRealizations(doc.tahun_anggaran));
}

/** Simpan keadaan dokumen ke backend dan kembalikan hasil simpanan yang sudah diperkaya realisasi. */
async function persist(doc: RkaDocument): Promise<RkaDocument> {
  const res = await apiRequest<ServerRkaWithState>(API_ENDPOINTS.RKA.UPDATE(String(doc.tahun_anggaran)), {
    method: 'PUT',
    body: { ...toBackendRkaPayload(doc), workflow_state: doc },
  });
  return enrich(res.data && res.data.id ? fromServer(res.data) : doc);
}

/** Sinkronkan payload versi kerja ke endpoint PUT /api/v1/rka/:id/working-version. */
async function syncWorkingVersionEndpoint(
  doc: RkaDocument,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    await apiRequest(API_ENDPOINTS.RKA.WORKING_VERSION(String(doc.tahun_anggaran)), {
      method: 'PUT',
      body: payload,
    });
  } catch {
    // Tetap gunakan hasil PUT /api/v1/rka/:id bila optimistic-lock/versinya belum tersinkron.
  }
}

function notFound(tahun: string | number): ApiResponse<RkaDocument> {
  return { success: false, message: `Dokumen RKA tahun ${tahun} tidak ditemukan`, data: null as unknown as RkaDocument };
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

function cloneActivities(activities: RkaActivity[] = []): RkaActivity[] {
  return JSON.parse(JSON.stringify(activities)) as RkaActivity[];
}

function appendAudit(doc: RkaDocument, entry: Omit<RkaAuditEntry, 'id' | 'waktu'>): RkaAuditEntry[] {
  return [{ id: newId(), waktu: new Date().toISOString(), ...entry }, ...(doc.audit_logs || [])];
}

function snapshotOf(doc: RkaDocument, activities: RkaActivity[] = doc.activities || []) {
  return { judul: doc.judul, total_anggaran: computeDocumentTotalPagu(activities), activities: cloneActivities(activities) };
}

export const rkaService = {
  /** Daftar dokumen RKA prodi dengan total pagu & realisasi terhitung otomatis. */
  getRkaList: async (): Promise<ApiResponse<RkaDocument[]>> => {
    try {
      const res = await apiRequest<ServerRkaWithState[]>(API_ENDPOINTS.RKA.LIST);
      const docs = (Array.isArray(res.data) ? res.data : []).map(fromServer);
      const enriched = await Promise.all(
        docs.map(async (d) => enrichRkaDocument(d, await fetchRealizations(d.tahun_anggaran).catch(() => [])))
      );
      enriched.sort((a, b) => Number(b.tahun_anggaran) - Number(a.tahun_anggaran));
      return { ...res, data: enriched };
    } catch (err) {
      return { success: false, message: err instanceof Error ? err.message : 'Gagal memuat RKA', data: [] };
    }
  },

  /** Detail dokumen RKA berdasarkan tahun anggaran (termasuk versi & realisasi). */
  getRkaByYear: async (tahun: string | number): Promise<ApiResponse<RkaDocument | null>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return { success: false, message: `Dokumen RKA tahun ${tahun} tidak ditemukan`, data: null };
    return { success: true, message: 'OK', data: await enrich(doc) };
  },

  /** Buat dokumen RKA tahun baru berstatus DRAF dengan versi awal v1. */
  createRka: async (data: {
    tahun_anggaran: number;
    judul: string;
    dibuat_oleh?: string;
    actorName?: string;
  }): Promise<ApiResponse<RkaDocument>> => {
    const tahunNum = Number(data.tahun_anggaran);
    if (!tahunNum || tahunNum < 2000 || tahunNum > 2100) {
      return { success: false, message: 'Tahun anggaran tidak valid.', data: null as unknown as RkaDocument };
    }
    if (await fetchDoc(tahunNum)) {
      return {
        success: false,
        message: `Dokumen RKA untuk Tahun Anggaran ${tahunNum} sudah ada.`,
        data: null as unknown as RkaDocument,
      };
    }

    const now = new Date().toISOString();
    const docId = newId();
    const v1Id = newId();
    const newDoc: RkaDocument = {
      id: docId,
      tahun_anggaran: tahunNum,
      judul: data.judul.trim(),
      status: 'DRAF',
      versi_kerja_id: v1Id,
      total_anggaran: 0,
      dibuat_oleh: data.dibuat_oleh || '',
      created_at: now,
      updated_at: now,
      activities: [],
      versions: [
        {
          id: v1Id,
          rka_id: docId,
          nomor_versi: 1,
          status: 'DRAF',
          total_anggaran: 0,
          draft_payload: { activities: [] },
          alasan_revisi: 'Penyusunan awal RKA tahun anggaran baru',
          row_version: 1,
          dibuat_oleh: data.dibuat_oleh || '',
          created_at: now,
        },
      ],
      audit_logs: [
        {
          id: newId(),
          waktu: now,
          aktor: data.actorName || 'Kaprodi',
          peran: 'KAPRODI',
          aksi: 'BUAT_RKA_DRAF',
          versi: 1,
          ringkasan: `Membuat dokumen RKA Tahun ${tahunNum} berstatus Draf (v1).`,
        },
      ],
    };

    const res = await apiRequest<ServerRkaWithState>(API_ENDPOINTS.RKA.CREATE, {
      method: 'POST',
      body: { ...toBackendRkaPayload(newDoc), dibuat_oleh: data.dibuat_oleh, workflow_state: newDoc },
    });
    return {
      success: true,
      message: 'Dokumen RKA Draf berhasil dibuat',
      data: res.data && res.data.id ? fromServer(res.data) : newDoc,
    };
  },

  /** Simpan perubahan butir kegiatan & pos anggaran pada Draf atau Versi Kerja (DRAF / PERLU_REVISI / DIAJUKAN). */
  saveDraftActivities: async (
    tahun: string | number,
    activities: RkaActivity[],
    options?: {
      judul?: string;
      alasanRevisi?: string;
      actorName?: string;
      actorRole?: string;
      summary?: string;
    }
  ): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    if (doc.status === 'DITUTUP' || doc.status === 'ARSIP') {
      return {
        success: false,
        message: 'Dokumen RKA sudah ditutup/diarsipkan dan tidak dapat diubah.',
        data: doc,
      };
    }

    const cloned = cloneActivities(activities);
    const totalOtomatis = computeDocumentTotalPagu(cloned);
    const versions = [...(doc.versions || [])];
    const workingIdx = versions.findIndex(
      (v) => v.id === doc.versi_kerja_id || isRkaWorkingVersionEditable(v)
    );
    if (doc.status !== 'DRAF' && !(doc.status === 'AKTIF' && workingIdx >= 0)) {
      return {
        success: false,
        message: 'Dokumen sudah Aktif/Ditutup. Buat Revisi RKA terlebih dahulu untuk mengubah butir kegiatan.',
        data: doc,
      };
    }
    if (workingIdx >= 0) {
      versions[workingIdx] = {
        ...versions[workingIdx],
        total_anggaran: totalOtomatis,
        draft_payload: { activities: cloned },
        alasan_revisi: options?.alasanRevisi ?? versions[workingIdx].alasan_revisi,
        row_version: (versions[workingIdx].row_version || 1) + 1,
      };
    }

    const isDraft = doc.status === 'DRAF';
    const nextJudul =
      isDraft && options?.judul?.trim() ? options.judul.trim() : doc.judul;
    const updatedDoc: RkaDocument = {
      ...doc,
      judul: nextJudul,
      activities: isDraft ? cloned : doc.activities,
      total_anggaran: isDraft ? totalOtomatis : doc.total_anggaran,
      versions,
      updated_at: new Date().toISOString(),
      audit_logs: appendAudit(doc, {
        aktor: options?.actorName || 'Kaprodi',
        peran: options?.actorRole || 'KAPRODI',
        aksi: 'SIMPAN_DRAF_KEGIATAN',
        versi: workingIdx >= 0 ? versions[workingIdx].nomor_versi : undefined,
        ringkasan:
          options?.summary ||
          `Memperbarui daftar butir kegiatan (${cloned.length} kegiatan, Total Pagu otomatis Rp ${totalOtomatis.toLocaleString('id-ID')}).`,
      }),
    };
    const saved = await persist(updatedDoc);
    const backendPayload = toBackendRkaPayload(updatedDoc);
    await syncWorkingVersionEndpoint(updatedDoc, {
      ...(isDraft ? { judul: nextJudul } : {}),
      catatan_perubahan:
        options?.alasanRevisi ||
        (workingIdx >= 0 ? versions[workingIdx].alasan_revisi : undefined) ||
        'Pembaruan draf versi kerja RKA',
      activities: backendPayload.activities,
      budget_items: backendPayload.budget_items,
    });
    return { success: true, message: 'Draf butir kegiatan berhasil disimpan', data: saved };
  },

  /** Perbarui judul & catatan metadata dokumen RKA selama status masih DRAF (belum AKTIF/DISETUJUI/DITUTUP/ARSIP). */
  updateRkaMetadata: async (
    tahun: string | number,
    data: {
      judul: string;
      catatan_revisi?: string;
      actorName?: string;
      actorRole?: string;
    }
  ): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    if (doc.status !== 'DRAF') {
      return {
        success: false,
        message: 'Judul dan metadata dokumen RKA hanya dapat diedit saat status masih Draf.',
        data: doc,
      };
    }
    const cleanJudul = data.judul.trim();
    if (!cleanJudul) {
      return { success: false, message: 'Judul dokumen RKA wajib diisi.', data: doc };
    }

    const versions = [...(doc.versions || [])];
    const workingIdx = versions.findIndex(
      (v) => v.id === doc.versi_kerja_id || isRkaWorkingVersionEditable(v)
    );
    if (workingIdx >= 0 && data.catatan_revisi !== undefined) {
      versions[workingIdx] = {
        ...versions[workingIdx],
        alasan_revisi: data.catatan_revisi.trim(),
        row_version: (versions[workingIdx].row_version || 1) + 1,
      };
    }

    const updatedDoc: RkaDocument = {
      ...doc,
      judul: cleanJudul,
      versions,
      updated_at: new Date().toISOString(),
      audit_logs: appendAudit(doc, {
        aktor: data.actorName || 'Admin Prodi',
        peran: data.actorRole || 'ADMIN_PRODI',
        aksi: 'UBAH_METADATA_RKA',
        versi: workingIdx >= 0 ? versions[workingIdx].nomor_versi : 1,
        ringkasan: `Memperbarui metadata dokumen RKA menjadi "${cleanJudul}".`,
      }),
    };

    const saved = await persist(updatedDoc);
    const backendPayload = toBackendRkaPayload(updatedDoc);
    await syncWorkingVersionEndpoint(updatedDoc, {
      judul: cleanJudul,
      catatan_perubahan: data.catatan_revisi?.trim() || 'Pembaruan metadata dokumen RKA',
      activities: backendPayload.activities,
      budget_items: backendPayload.budget_items,
    });
    return {
      success: true,
      message: 'Judul dan metadata dokumen RKA berhasil diperbarui.',
      data: saved,
    };
  },

  /** Buka revisi baru dari RKA berstatus AKTIF; versi aktif disimpan sebagai snapshot baca-saja. */
  startRevision: async (
    tahun: string | number,
    alasanRevisi: string,
    actorId: string,
    actorName: string
  ): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    if (doc.status !== 'AKTIF') {
      return { success: false, message: 'Revisi hanya dapat dibuat dari dokumen RKA berstatus Aktif.', data: doc };
    }
    if (!alasanRevisi.trim()) {
      return { success: false, message: 'Alasan revisi wajib diisi.', data: doc };
    }

    const existingWorking = (doc.versions || []).find((v) => isRkaWorkingVersionEditable(v));
    if (existingWorking) {
      return {
        success: true,
        message: `Melanjutkan draf revisi v${existingWorking.nomor_versi}.`,
        data: await persist({ ...doc, versi_kerja_id: existingWorking.id }),
      };
    }

    const now = new Date().toISOString();
    const versions = [...(doc.versions || [])].map((v) =>
      (v.id === doc.versi_aktif_id || v.status === 'DISETUJUI') && !v.snapshot ? { ...v, snapshot: snapshotOf(doc) } : v
    );
    const nextNomor = versions.reduce((m, v) => Math.max(m, v.nomor_versi), 0) + 1;
    const clonedActs = cloneActivities(doc.activities);
    const newVersion: RkaVersion = {
      id: newId(),
      rka_id: doc.id,
      nomor_versi: nextNomor,
      status: 'DRAF',
      total_anggaran: computeDocumentTotalPagu(clonedActs),
      draft_payload: { activities: clonedActs },
      alasan_revisi: alasanRevisi.trim(),
      row_version: 1,
      dibuat_oleh: actorId,
      created_at: now,
    };

    const updatedDoc: RkaDocument = {
      ...doc,
      versi_kerja_id: newVersion.id,
      versions: [...versions, newVersion],
      updated_at: now,
      audit_logs: appendAudit(doc, {
        aktor: actorName,
        peran: 'KAPRODI',
        aksi: 'BUAT_REVISI',
        versi: nextNomor,
        ringkasan: `Membuka draf revisi v${nextNomor}. Alasan: ${alasanRevisi.trim()}`,
      }),
    };
    return { success: true, message: `Draf Revisi v${nextNomor} berhasil dibuat.`, data: await persist(updatedDoc) };
  },

  /** Batalkan draf revisi yang belum disahkan tanpa mengubah versi aktif. */
  cancelRevision: async (tahun: string | number, actorName: string): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    const working = (doc.versions || []).find(
      (v) => v.id === doc.versi_kerja_id && isRkaWorkingVersionEditable(v)
    );
    if (!working || doc.status !== 'AKTIF') {
      return { success: false, message: 'Tidak ada draf revisi aktif untuk dibatalkan.', data: doc };
    }
    const updatedDoc: RkaDocument = {
      ...doc,
      versi_kerja_id: undefined,
      versions: (doc.versions || []).filter((v) => v.id !== working.id),
      updated_at: new Date().toISOString(),
      audit_logs: appendAudit(doc, {
        aktor: actorName,
        peran: 'KAPRODI',
        aksi: 'BATALKAN_REVISI',
        versi: working.nomor_versi,
        ringkasan: `Membatalkan draf revisi v${working.nomor_versi}; versi aktif tetap dipertahankan.`,
      }),
    };
    return { success: true, message: `Draf revisi v${working.nomor_versi} dibatalkan.`, data: await persist(updatedDoc) };
  },

  /** Sahkan RKA (Draf awal maupun Revisi) oleh Kaprodi setelah validasi. */
  approveRka: async (
    tahun: string | number,
    actorId: string,
    actorName: string,
    catatan?: string
  ): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);

    const versions = [...(doc.versions || [])];
    const workingIdx = versions.findIndex(
      (v) => v.id === doc.versi_kerja_id || v.status === 'DRAF' || v.status === 'DIAJUKAN'
    );
    const targetActivities: RkaActivity[] =
      workingIdx >= 0 && versions[workingIdx].draft_payload?.activities
        ? cloneActivities(versions[workingIdx].draft_payload!.activities as RkaActivity[])
        : cloneActivities(doc.activities);

    const validation = validateRkaForApproval(targetActivities, doc.tahun_anggaran);
    if (!validation.valid) {
      return { success: false, message: validation.errors.join(' '), data: await enrich(doc) };
    }

    const now = new Date().toISOString();
    const totalPagu = computeDocumentTotalPagu(targetActivities);
    const updatedVersions = versions.map((v) =>
      v.status === 'DISETUJUI' ? { ...v, status: 'DIGANTIKAN' as const, snapshot: v.snapshot || snapshotOf(doc) } : v
    );
    const approval = {
      status: 'DISETUJUI' as const,
      total_anggaran: totalPagu,
      ditinjau_oleh: actorId,
      ditinjau_at: now,
      catatan_peninjauan: catatan || 'Disetujui & disahkan oleh Kaprodi.',
      diterapkan_at: now,
      snapshot: { judul: doc.judul, total_anggaran: totalPagu, activities: cloneActivities(targetActivities) },
    };

    let ratified: RkaVersion;
    if (workingIdx >= 0) {
      ratified = { ...updatedVersions[workingIdx], ...approval };
      updatedVersions[workingIdx] = ratified;
    } else {
      ratified = {
        id: newId(),
        rka_id: doc.id,
        nomor_versi: updatedVersions.reduce((m, v) => Math.max(m, v.nomor_versi), 0) + 1,
        row_version: 1,
        dibuat_oleh: actorId,
        created_at: now,
        ...approval,
      };
      updatedVersions.push(ratified);
    }

    const isFirstApproval = doc.status === 'DRAF';
    const updatedDoc: RkaDocument = {
      ...doc,
      status: 'AKTIF',
      versi_aktif_id: ratified.id,
      versi_kerja_id: undefined,
      total_anggaran: totalPagu,
      activities: targetActivities,
      versions: updatedVersions,
      disetujui_oleh: actorId,
      disetujui_at: now,
      updated_at: now,
      audit_logs: appendAudit(doc, {
        aktor: actorName,
        peran: 'KAPRODI',
        aksi: isFirstApproval ? 'PENGESAHAN_RKA' : 'PENGESAHAN_REVISI',
        versi: ratified.nomor_versi,
        ringkasan: isFirstApproval
          ? `Mengesahkan RKA TA ${doc.tahun_anggaran} (v${ratified.nomor_versi}) — Total Pagu Rp ${totalPagu.toLocaleString('id-ID')}.`
          : `Mengesahkan Revisi v${ratified.nomor_versi} — Total Pagu Rp ${totalPagu.toLocaleString('id-ID')}. Versi sebelumnya diarsipkan read-only.`,
      }),
    };
    return {
      success: true,
      message: `RKA v${ratified.nomor_versi} berhasil disetujui dan diaktifkan.`,
      data: await persist(updatedDoc),
    };
  },

  submitWorkingVersion: async (
    tahun: string | number,
    actorId: string,
    actorName: string
  ): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    const now = new Date().toISOString();
    const updatedDoc: RkaDocument = {
      ...doc,
      versions: (doc.versions || []).map((v) =>
        v.id === doc.versi_kerja_id || v.status === 'DRAF' || v.status === 'PERLU_REVISI'
          ? { ...v, status: 'DIAJUKAN' as const, diajukan_oleh: actorId, diajukan_at: now }
          : v
      ),
      updated_at: now,
      audit_logs: appendAudit(doc, {
        aktor: actorName,
        peran: 'ADMIN_PRODI',
        aksi: 'AJUKAN_VERSI_RKA',
        ringkasan: `Mengajukan versi kerja RKA TA ${doc.tahun_anggaran} untuk persetujuan Kaprodi.`,
      }),
    };
    return {
      success: true,
      message: 'Versi kerja RKA berhasil diajukan untuk persetujuan Kaprodi.',
      data: await persist(updatedDoc),
    };
  },

  closeRka: async (tahun: string | number, actorId: string, actorName: string): Promise<ApiResponse<RkaDocument>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return notFound(tahun);
    if (doc.status !== 'AKTIF') {
      return { success: false, message: 'Hanya dokumen RKA berstatus AKTIF yang dapat ditutup.', data: doc };
    }
    const now = new Date().toISOString();
    const updatedDoc: RkaDocument = {
      ...doc,
      status: 'DITUTUP',
      versi_kerja_id: undefined,
      ditutup_oleh: actorId,
      ditutup_at: now,
      updated_at: now,
      audit_logs: appendAudit(doc, {
        aktor: actorName,
        peran: 'KAPRODI',
        aksi: 'TUTUP_RKA',
        ringkasan: `Menutup dokumen RKA TA ${doc.tahun_anggaran} (akhir tahun anggaran, baca-saja).`,
      }),
    };
    return {
      success: true,
      message: `Dokumen RKA TA ${doc.tahun_anggaran} resmi ditutup (baca-saja).`,
      data: await persist(updatedDoc),
    };
  },

  /** Daftar transaksi realisasi untuk dokumen RKA tahun tertentu (manual & perjalanan dinas). */
  getRealizationsByYear: async (tahun: string | number): Promise<ApiResponse<RkaRealization[]>> => {
    const doc = await fetchDoc(tahun);
    if (!doc) return { success: false, message: 'Dokumen RKA tidak ditemukan', data: [] };
    return { success: true, message: 'OK', data: getDocumentRealizations(doc, await fetchRealizations(tahun)) };
  },

  /** Catat realisasi anggaran manual + perbarui status pelaksanaan kegiatan. */
  addRealization: async (
    arg1: string | number | Partial<RkaRealization>,
    arg2?: RealizationInput
  ): Promise<ApiResponse<RkaRealization>> => {
    const tahun = typeof arg1 === 'object' ? '' : String(arg1);
    const data: RealizationInput = typeof arg1 === 'object' ? arg1 : arg2 || {};
    if (!tahun) throw new Error('Tahun anggaran RKA wajib diketahui untuk mencatat realisasi.');
    if (!data.rka_budget_item_id) throw new Error('Pos anggaran RKA wajib dipilih.');

    const res = await apiRequest<ServerRealization>(API_ENDPOINTS.RKA.REALIZATIONS(tahun), {
      method: 'POST',
      body: {
        budget_item_id: data.rka_budget_item_id,
        tanggal_realisasi: data.tanggal_realisasi || new Date().toLocaleDateString('en-CA'),
        nominal: Number(data.nominal_realisasi) || 0,
        uraian: data.uraian || 'Pengeluaran anggaran',
        sumber_pencatatan: data.sumber_pencatatan || 'MANUAL',
        bukti_transaksi_url: data.bukti_transaksi_url,
        client_state: {
          nama_berkas_bukti: data.nama_berkas_bukti,
          mime_type_bukti: data.mime_type_bukti,
          ukuran_berkas_bukti: data.ukuran_berkas_bukti,
          data_url_bukti: data.data_url_bukti,
          status_pelaksanaan_saat_catat: data.status_pelaksanaan,
          status: 'AKTIF',
        },
      },
    });
    const newReal = fromServerRealization(res.data);

    // Perbarui status pelaksanaan kegiatan & jejak audit pada dokumen RKA terkait.
    const doc = await fetchDoc(tahun);
    if (doc) {
      let targetActName = '';
      const activities = (doc.activities || []).map((act) => {
        const matches =
          act.id === data.activity_id || (act.budget_items || []).some((b) => b.id === newReal.rka_budget_item_id);
        if (!matches) return act;
        targetActName = act.nama_kegiatan;
        if (!data.status_pelaksanaan) return act;
        return {
          ...act,
          status_pelaksanaan: data.status_pelaksanaan,
          tanggal_realisasi_mulai:
            act.tanggal_realisasi_mulai ||
            (data.status_pelaksanaan !== 'BELUM_DILAKSANAKAN' ? newReal.tanggal_realisasi : undefined),
          tanggal_realisasi_selesai:
            data.status_pelaksanaan === 'TERLAKSANA' ? newReal.tanggal_realisasi : act.tanggal_realisasi_selesai,
        };
      });
      await persist({
        ...doc,
        activities,
        updated_at: new Date().toISOString(),
        audit_logs: appendAudit(doc, {
          aktor: data.actorName || 'Admin Prodi',
          peran: data.actorRole || 'ADMIN_PRODI',
          aksi: 'CATAT_REALISASI',
          ringkasan: `Mencatat realisasi Rp ${newReal.nominal_realisasi.toLocaleString('id-ID')} pada "${targetActName || newReal.rka_budget_item_id}" (${newReal.uraian}).`,
        }),
      });
    }
    return { success: true, message: 'Realisasi anggaran disimpan', data: newReal };
  },

  /** Persentase dan analitika serapan pagu RKA. */
  getSerapan: async (tahun: string): Promise<ApiResponse<RkaSerapan>> => {
    try {
      const res = await apiRequest<RkaSerapan>(API_ENDPOINTS.RKA.SERAPAN(tahun));
      if (res.data) return res;
    } catch {
      // Hitung dari dokumen yang dimuat dari backend.
    }
    const detail = await rkaService.getRkaByYear(tahun);
    const doc = detail.data;
    const totalPagu = doc?.total_anggaran || 0;
    const totalRealisasi = doc?.total_realisasi || 0;
    return {
      success: Boolean(doc),
      message: doc ? 'OK' : detail.message,
      data: {
        tahun_anggaran: tahun,
        total_pagu: totalPagu,
        total_realisasi: totalRealisasi,
        persentase_serapan: doc?.persentase_serapan || 0,
        sisa_anggaran: totalPagu - totalRealisasi,
      },
    };
  },
};

export default rkaService;
