import { apiClient } from '../client';
import { API_ENDPOINTS } from '../endpoints';
import type { BusinessTrip, BusinessTripCost, TripStatus } from '@/lib/types';
import type { TripRecap } from '@/lib/types/api';

const paths = API_ENDPOINTS.TRIPS;
type ServerCost = BusinessTripCost & { nominal_estimasi: number; nominal_realisasi: number; realisasi_diisi?: boolean };
type ServerMember = BusinessTrip['participants'][number] & { peran_tugas?: string; nama_peserta?: string };
type ServerTrip = Omit<BusinessTrip, 'status' | 'costs'> & {
  status: TripStatus | 'DRAFT' | 'DISETUJUI_KAPRODI' | 'LAPORAN_TERVERIFIKASI';
  costs?: ServerCost[];
  keperluan: string;
  nama_pengaju?: string;
  members?: ServerMember[];
  report?: { ringkasan_hasil?: string; submitted_at?: string };
};
export interface PendingTripDocument {
  file: File;
  kategori: string;
}

function normalize(t: ServerTrip): BusinessTrip {
  const status = t.status === 'DRAFT' ? 'DRAF' : t.status === 'DISETUJUI_KAPRODI' ? 'DISETUJUI' :
    t.status === 'LAPORAN_TERVERIFIKASI' ? 'SELESAI' : t.status;
  const proofs = (t.proofs ?? []).map((p, idx) => ({
    ...p,
    id: p.id || `${t.id}-proof-${p.kategori}-${idx}`,
  }));
  const rawMembers = t.members ?? [];
  const hasExplicitLead = rawMembers.some((m) => m.peran_tugas === 'KETUA_ROMBONGAN');
  return {
    ...t, status, maksud_kegiatan: t.keperluan ?? t.maksud_kegiatan, proofs,
    laporan_hasil: t.report?.ringkasan_hasil, laporan_dikirim_at: t.report?.submitted_at,
    is_belum_lengkap: status === 'DISETUJUI' && Boolean(t.catatan_kelengkapan),
    pengaju:
      t.pengaju ||
      (t.nama_pengaju
        ? {
            id: t.diajukan_oleh,
            nama_lengkap: t.nama_pengaju,
            email: '',
            is_active: true,
            created_at: t.created_at || '',
            updated_at: t.updated_at || '',
          }
        : undefined),
    participants: rawMembers.map((m, idx) => {
      const isLead = hasExplicitLead
        ? m.peran_tugas === 'KETUA_ROMBONGAN'
        : idx === 0 || (m.peran_tugas || '').toUpperCase().includes('KETUA');
      return {
        ...m,
        id: m.id || `${t.id}-member-${m.user_id || idx}`,
        peran: isLead ? 'KETUA_ROMBONGAN' : 'ANGGOTA',
        user:
          m.user ||
          (m.nama_peserta
            ? {
                id: m.user_id,
                nama_lengkap: m.nama_peserta,
                email: '',
                is_active: true,
                created_at: t.created_at || '',
                updated_at: t.updated_at || '',
              }
            : undefined),
      };
    }),
    costs: (t.costs ?? []).map((c, idx) => {
      const category = c.komponen === 'TRANSPORTASI' ? 'TIKET' : c.komponen === 'AKOMODASI' ? 'BUKTI_PENGINAPAN' : 'KUITANSI';
      const hasActual = Boolean(c.realisasi_diisi || c.nominal_realisasi > 0 || status === 'DILAPORKAN' || status === 'SELESAI');
      return {
        ...c,
        id: c.id || `${t.id}-cost-${c.komponen}-${idx}`,
        estimasi_biaya: c.nominal_estimasi,
        realisasi_biaya: hasActual ? c.nominal_realisasi : undefined,
        // Kuitansi berlaku untuk komponen mana pun, sama seperti aturan konfirmasi di server.
        nama_berkas_bukti: (proofs.find(p => p.kategori === category) ?? proofs.find(p => p.kategori === 'KUITANSI'))?.file_name,
      };
    }),
  };
}
async function detail(id: string) {
  const res = await apiClient.get<ServerTrip>(paths.DETAIL(id));
  return { ...res, data: normalize(res.data) };
}
async function uploadProofFile(tripId: string, file: File, kategori: string) {
  const formData = new FormData();
  formData.set('file', file);
  formData.set('kategori', kategori);
  return apiClient.upload(paths.DETAIL(tripId) + '/proofs', formData);
}
function payload(data: Partial<BusinessTrip>) {
  return {
    nomor_surat_tugas: data.nomor_surat_tugas, tujuan: data.tujuan, tanggal_berangkat: data.tanggal_berangkat, tanggal_kembali: data.tanggal_kembali,
    sumber_dana: data.sumber_dana, rka_budget_item_id: data.rka_budget_item_id, keperluan: data.maksud_kegiatan,
    members: data.participants?.map(m => ({ user_id: m.user_id, peran_tugas: m.peran })),
    costs: data.costs?.map(c => ({ komponen: c.komponen, nominal_estimasi: c.estimasi_biaya, keterangan: c.keterangan })),
  };
}
export const tripService = {
  async getTrips(params?: Record<string, unknown>) {
    const res = await apiClient.get<ServerTrip[]>(paths.LIST, { params });
    return { ...res, data: (res.data ?? []).map(normalize) };
  },
  getTripById: detail,
  uploadProof: uploadProofFile,
  async createTrip(data: Partial<BusinessTrip>, pendingDocs?: PendingTripDocument[]) {
    const res = await apiClient.post<ServerTrip>(paths.CREATE, payload(data));
    if (pendingDocs?.length) {
      await Promise.all(
        pendingDocs.map((doc) => uploadProofFile(res.data.id, doc.file, doc.kategori))
      );
    }
    const shouldSubmit = data.status === 'DIAJUKAN';
    if (shouldSubmit) await apiClient.post(paths.SUBMIT(res.data.id));
    if (!pendingDocs?.length && !shouldSubmit && res.data) {
      return { ...res, data: normalize(res.data) };
    }
    return detail(res.data.id);
  },
  async updateTrip(
    id: string,
    data: Partial<BusinessTrip>,
    pendingDocs?: PendingTripDocument[],
    options?: { submitAfterUpdate?: boolean }
  ) {
    const res = await apiClient.put<ServerTrip>(paths.UPDATE(id), payload(data));
    if (pendingDocs?.length) {
      await Promise.all(
        pendingDocs.map((doc) => uploadProofFile(id, doc.file, doc.kategori))
      );
    }
    const shouldSubmit = options?.submitAfterUpdate ?? data.status === 'DIAJUKAN';
    if (shouldSubmit) await apiClient.post(paths.SUBMIT(id));
    if (!pendingDocs?.length && !shouldSubmit && res.data) {
      return { ...res, data: normalize(res.data) };
    }
    return detail(id);
  },
  deleteTrip: (id: string) => apiClient.delete<void>(paths.DELETE(id)),
  async submitTrip(id: string) {
    await apiClient.post(paths.SUBMIT(id));
    return detail(id);
  },
  async approveTrip(id: string, data: { status?: TripStatus; nomor_surat_tugas?: string; catatan?: string; disetujui_oleh?: string }) {
    await apiClient.post(paths.APPROVE(id), { status: data.status ?? 'DISETUJUI', nomor_surat_tugas: data.nomor_surat_tugas, catatan: data.catatan });
    return detail(id);
  },
  async rejectTrip(id: string, catatan?: string) {
    await apiClient.post(paths.APPROVE(id), { status: 'DITOLAK', catatan });
    return detail(id);
  },
  async submitReport(id: string, data: {
    ringkasan?: string; ringkasan_hasil?: string; file_url?: string; biaya_realisasi?: number;
    realisasi_biaya?: number; costs?: BusinessTripCost[]; catatan?: string;
  }) {
    await apiClient.post(paths.REPORT(id), {
      ringkasan_hasil: data.ringkasan_hasil || data.ringkasan, file_laporan_url: data.file_url,
      costs: data.costs?.map(c => ({ komponen: c.komponen, nominal_realisasi: c.realisasi_biaya, keterangan: c.keterangan })),
    });
    return detail(id);
  },
  async confirmCompleteness(id: string, data: { lengkap: boolean; catatan?: string; dikonfirmasi_oleh?: string }) {
    await apiClient.post(paths.DETAIL(id) + '/confirm', { lengkap: data.lengkap, catatan: data.catatan });
    return detail(id);
  },
  getRecap: () => apiClient.get<TripRecap>(paths.RECAP),
};
export default tripService;
