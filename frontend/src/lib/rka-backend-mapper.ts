import type {
  RkaActivity,
  RkaActivityExecutionStatus,
  RkaBudgetCategory,
  RkaBudgetItem,
  RkaBudgetSource,
  RkaDocument,
  RkaQuarter,
  RkaRealization,
} from './types';

interface ServerBudgetItem {
  id: string;
  rka_id?: string;
  activity_id?: string;
  kode_mata_anggaran?: string;
  kode_pos?: string;
  nama_kegiatan?: string;
  nama_pos?: string;
  kategori?: string;
  kategori_pos?: string;
  sumber_dana?: string;
  triwulan?: number;
  volume?: number;
  satuan?: string;
  harga_satuan?: number;
  nominal_anggaran?: number;
  anggaran_alokasi?: number;
  anggaran_terpakai?: number;
  realisasi_total?: number;
  sisa_anggaran?: number;
  is_active?: boolean;
}

interface ServerActivity {
  id: string;
  rka_id?: string;
  kode_kegiatan?: string;
  nama_kegiatan?: string;
  indikator_kinerja?: string;
  target_kinerja?: string;
  target_indikator?: string;
  jadwal_mulai?: string;
  jadwal_selesai?: string;
  jadwal_triwulan?: RkaQuarter[];
  triwulan?: number;
  penanggung_jawab_id?: string;
  penanggung_jawab_nama?: string;
  status_pelaksanaan?: string;
  is_active?: boolean;
  budget_items?: ServerBudgetItem[];
}

export interface ServerRkaDocument {
  id: string;
  tahun_anggaran: string | number;
  judul?: string;
  status: string;
  pagu_total?: number;
  total_anggaran?: number;
  total_terpakai?: number;
  total_realisasi?: number;
  sisa_anggaran?: number;
  persentase_serapan?: number;
  versi_aktif_id?: string;
  versi_kerja_id?: string;
  catatan_revisi?: string;
  dibuat_oleh?: string;
  activities?: ServerActivity[];
  budget_items?: ServerBudgetItem[];
  versions?: RkaDocument['versions'];
  audit_logs?: RkaDocument['audit_logs'];
  created_at?: string;
  updated_at?: string;
}

function mapCategory(raw: string | undefined, namaPos: string, kodePos: string): RkaBudgetCategory {
  const up = (raw || '').toUpperCase();
  if (up === 'BELANJA_BARANG' || up === 'BELANJA_JASA' || up === 'HONOR' || up === 'PERJALANAN_DINAS' || up === 'LAINNYA') {
    return up;
  }
  if (kodePos.startsWith('5.2.1') || namaPos.toLowerCase().includes('perjalanan dinas')) {
    return 'PERJALANAN_DINAS';
  }
  if (up === 'INVESTASI') return 'BELANJA_BARANG';
  if (up === 'PENGEMBANGAN' || up === 'OPERASIONAL') return 'BELANJA_JASA';
  return 'LAINNYA';
}

function mapSource(raw?: string): RkaBudgetSource {
  const up = (raw || '').toUpperCase();
  if (
    up === 'DANA_RUTIN_PRODI' ||
    up === 'RKAT' ||
    up === 'HIBAH' ||
    up === 'DANA_UNIVERSITAS' ||
    up === 'DANA_FAKULTAS' ||
    up === 'PNBP' ||
    up === 'LAINNYA'
  ) {
    return up;
  }
  if (up.includes('RKAT')) return 'RKAT';
  if (up.includes('UNIVERSITAS')) return 'DANA_UNIVERSITAS';
  if (up.includes('FAKULTAS')) return 'DANA_FAKULTAS';
  return 'DANA_RUTIN_PRODI';
}

function mapExecStatus(raw?: string): RkaActivityExecutionStatus {
  const up = (raw || '').toUpperCase();
  if (up === 'TERLAKSANA' || up === 'DIBATALKAN' || up === 'BERJALAN' || up === 'BELUM_DILAKSANAKAN') {
    return up;
  }
  if (up === 'SEDANG_BERJALAN') return 'BERJALAN';
  return 'BELUM_DILAKSANAKAN';
}

function quarterFromNumber(q?: number): RkaQuarter {
  const clamped = Math.min(4, Math.max(1, Number(q) || 1));
  return `TW${clamped}` as RkaQuarter;
}

function quarterRange(tahun: number, q: number): { start: string; end: string } {
  const clamped = Math.min(4, Math.max(1, q || 1));
  const startMonth = String((clamped - 1) * 3 + 1).padStart(2, '0');
  const endMonthNum = clamped * 3;
  const endMonth = String(endMonthNum).padStart(2, '0');
  const lastDay = new Date(tahun, endMonthNum, 0).getDate();
  return {
    start: `${tahun}-${startMonth}-01`,
    end: `${tahun}-${endMonth}-${String(lastDay).padStart(2, '0')}`,
  };
}

function mapServerBudgetItem(item: ServerBudgetItem, activityId: string): RkaBudgetItem {
  const kodePos = item.kode_pos || item.kode_mata_anggaran || 'POS';
  const namaPos = item.nama_pos || item.nama_kegiatan || 'Pos Anggaran';
  const nominal = Number(item.nominal_anggaran ?? item.anggaran_alokasi ?? 0) || 0;
  const realisasi = Number(item.realisasi_total ?? item.anggaran_terpakai ?? 0) || 0;
  const volume = Number(item.volume) || 1;
  const hargaSatuan = Number(item.harga_satuan ?? (volume > 0 ? Math.round(nominal / volume) : nominal)) || 0;
  return {
    id: item.id,
    activity_id: item.activity_id || activityId,
    kode_pos: kodePos,
    nama_pos: namaPos,
    kategori_pos: mapCategory(item.kategori_pos || item.kategori, namaPos, kodePos),
    volume,
    satuan: item.satuan || 'Paket',
    harga_satuan: hargaSatuan,
    nominal_anggaran: nominal,
    sumber_dana: mapSource(item.sumber_dana),
    is_active: item.is_active !== false,
    realisasi_total: realisasi,
    sisa_anggaran: item.sisa_anggaran !== undefined ? Number(item.sisa_anggaran) : nominal - realisasi,
  };
}

/**
 * Konversi RkaDocument respons Go backend (yang menyimpan budget_items di level atas)
 * ke struktur frontend RkaDocument (budget_items tersemat pada tiap activity).
 */
export function normalizeServerRkaDocument(raw: ServerRkaDocument): RkaDocument {
  const tahun = Number(raw.tahun_anggaran) || new Date().getFullYear();
  const status = raw.status === 'DRAFT' ? 'DRAF' : (raw.status as RkaDocument['status']);
  const now = new Date().toISOString();

  const activities: RkaActivity[] = (raw.activities || []).map((act, idx) => {
    const qNum = Number(act.triwulan) || 1;
    const range = quarterRange(tahun, qNum);
    return {
      id: act.id || `act-${tahun}-${idx + 1}`,
      rka_id: act.rka_id || raw.id,
      kode_kegiatan: act.kode_kegiatan || `KEG-0${idx + 1}`,
      nama_kegiatan: act.nama_kegiatan || `Kegiatan ${idx + 1}`,
      indikator_kinerja: act.indikator_kinerja || 'Terlaksananya program kerja prodi',
      target_indikator: act.target_indikator || act.target_kinerja || '100%',
      jadwal_mulai: act.jadwal_mulai || range.start,
      jadwal_selesai: act.jadwal_selesai || range.end,
      jadwal_triwulan: act.jadwal_triwulan?.length ? act.jadwal_triwulan : [quarterFromNumber(qNum)],
      penanggung_jawab_id: act.penanggung_jawab_id || 'u-kaprodi',
      penanggung_jawab_nama: act.penanggung_jawab_nama,
      status_pelaksanaan: mapExecStatus(act.status_pelaksanaan),
      is_active: act.is_active !== false,
      budget_items: (act.budget_items || []).map((b) => mapServerBudgetItem(b, act.id)),
    };
  });

  const attachedIds = new Set(activities.flatMap((a) => (a.budget_items || []).map((b) => b.id)));
  const topLevelItems = (raw.budget_items || []).filter((b) => !attachedIds.has(b.id));

  for (const item of topLevelItems) {
    const targetByActivity = item.activity_id ? activities.find((a) => a.id === item.activity_id) : undefined;
    const targetByQuarter =
      !targetByActivity && item.triwulan
        ? activities.find((a) => (a.jadwal_triwulan || []).includes(quarterFromNumber(item.triwulan)))
        : undefined;
    const matched = targetByActivity || targetByQuarter;

    if (matched) {
      matched.budget_items = [...(matched.budget_items || []), mapServerBudgetItem(item, matched.id)];
    } else {
      const qNum = Number(item.triwulan) || 1;
      const range = quarterRange(tahun, qNum);
      const actId = `act-auto-${item.id}`;
      activities.push({
        id: actId,
        rka_id: raw.id,
        kode_kegiatan: `KEG-0${activities.length + 1}`,
        nama_kegiatan: item.nama_kegiatan || item.nama_pos || 'Kegiatan Program Studi',
        indikator_kinerja: `Realisasi pos ${item.kode_mata_anggaran || item.kode_pos || 'anggaran'}`,
        target_indikator: '100%',
        jadwal_mulai: range.start,
        jadwal_selesai: range.end,
        jadwal_triwulan: [quarterFromNumber(qNum)],
        penanggung_jawab_id: 'u-kaprodi',
        status_pelaksanaan: 'BERJALAN',
        is_active: item.is_active !== false,
        budget_items: [mapServerBudgetItem(item, actId)],
      });
    }
  }

  const totalPagu = activities
    .filter((a) => a.is_active !== false)
    .reduce((sum, a) => sum + (a.budget_items || []).reduce((s, b) => s + (b.nominal_anggaran || 0), 0), 0);

  return {
    id: raw.id,
    tahun_anggaran: tahun,
    judul: raw.judul || `RKA Program Studi TA ${tahun}`,
    status,
    versi_aktif_id: raw.versi_aktif_id,
    versi_kerja_id: raw.versi_kerja_id,
    total_anggaran: totalPagu || Number(raw.pagu_total ?? raw.total_anggaran ?? 0),
    total_realisasi: Number(raw.total_realisasi ?? raw.total_terpakai ?? 0),
    persentase_serapan: Number(raw.persentase_serapan ?? 0),
    dibuat_oleh: raw.dibuat_oleh || 'u-kaprodi',
    created_at: raw.created_at || now,
    updated_at: raw.updated_at || now,
    activities,
    versions: (raw.versions || []).map((v) => ({
      ...v,
      status: (v.status as string) === 'DRAFT' ? 'DRAF' : v.status,
      total_anggaran: v.total_anggaran ?? totalPagu,
    })),
    audit_logs: raw.audit_logs || [],
  };
}

/**
 * Sinkronisasi realisasi awal (anggaran_terpakai) dari Go backend ke daftar realisasi lokal tanpa duplikasi.
 */
export function syncServerBaselineRealizations(
  rawDocs: ServerRkaDocument[],
  existing: RkaRealization[]
): RkaRealization[] {
  const hasRealizationForItem = new Set(
    existing.filter((r) => r.status !== 'DIBATALKAN').map((r) => r.rka_budget_item_id)
  );
  const additions: RkaRealization[] = [];

  for (const doc of rawDocs) {
    const tahun = Number(doc.tahun_anggaran) || new Date().getFullYear();
    for (const item of doc.budget_items || []) {
      const used = Number(item.anggaran_terpakai) || 0;
      if (used <= 0 || hasRealizationForItem.has(item.id)) continue;
      hasRealizationForItem.add(item.id);
      additions.push({
        id: `real-server-${item.id}`,
        rka_budget_item_id: item.id,
        tanggal_realisasi: `${tahun}-01-15`,
        nominal_realisasi: used,
        uraian: `Realisasi tercatat pada ${item.kode_mata_anggaran || item.kode_pos || 'Pos'} — ${item.nama_kegiatan || item.nama_pos || 'RKA'}`,
        sumber_pencatatan: 'MANUAL',
        status: 'AKTIF',
        dicatat_oleh: 'u-admin',
        created_at: doc.updated_at || new Date().toISOString(),
      });
    }
  }

  return additions.length > 0 ? [...additions, ...existing] : existing;
}

/**
 * Konversi RkaDocument frontend menjadi payload kompatibel Go backend (tahun_anggaran string + top-level budget_items)
 * agar pengeditan & pengesahan RKA langsung memperbarui GET /trips/budget-options.
 */
export function toBackendRkaPayload(doc: RkaDocument) {
  const activeActivities = (doc.activities || []).filter((a) => a.is_active !== false);
  const budgetItems = activeActivities.flatMap((act) => {
    const qStr = act.jadwal_triwulan?.[0] || 'TW1';
    const triwulan = Number(qStr.replace('TW', '')) || 1;
    return (act.budget_items || [])
      .filter((b) => b.is_active !== false)
      .map((item) => {
        const nominal = Number(item.nominal_anggaran) || (Number(item.volume) || 0) * (Number(item.harga_satuan) || 0);
        const used = Number(item.realisasi_total) || 0;
        return {
          id: item.id,
          rka_id: doc.id,
          activity_id: act.id,
          kode_mata_anggaran: item.kode_pos,
          nama_kegiatan: item.nama_pos,
          kategori: item.kategori_pos,
          sumber_dana: item.sumber_dana,
          triwulan,
          anggaran_alokasi: nominal,
          anggaran_terpakai: used,
          sisa_anggaran: nominal - used,
          is_active: true,
        };
      });
  });

  const paguTotal = budgetItems.reduce((sum, item) => sum + item.anggaran_alokasi, 0);

  return {
    id: doc.id,
    tahun_anggaran: String(doc.tahun_anggaran),
    judul: doc.judul,
    status: doc.status === 'DRAF' ? 'DRAFT' : doc.status,
    pagu_total: paguTotal,
    catatan_revisi: doc.versions?.find((v) => v.id === doc.versi_kerja_id)?.alasan_revisi || '',
    activities: activeActivities.map((act) => {
      const qStr = act.jadwal_triwulan?.[0] || 'TW1';
      const triwulan = Number(qStr.replace('TW', '')) || 1;
      return {
        id: act.id,
        rka_id: doc.id,
        nama_kegiatan: act.nama_kegiatan,
        indikator_kinerja: act.indikator_kinerja,
        target_kinerja: act.target_indikator,
        jadwal_mulai: act.jadwal_mulai,
        jadwal_selesai: act.jadwal_selesai,
        triwulan,
        penanggung_jawab_id: act.penanggung_jawab_id,
        status_pelaksanaan: act.status_pelaksanaan,
        is_active: true,
      };
    }),
    budget_items: budgetItems,
  };
}
