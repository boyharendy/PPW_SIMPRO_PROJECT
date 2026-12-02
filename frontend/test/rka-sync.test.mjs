import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeServerRkaDocument,
  toBackendRkaPayload,
  syncServerBaselineRealizations,
} from '../src/lib/rka-backend-mapper.ts';

const sampleServerDoc = {
  id: 'rka-2025-uuid',
  tahun_anggaran: '2025',
  judul: 'RKA Program Studi Sistem Informasi 2025',
  status: 'AKTIF',
  pagu_total: 250000000,
  total_terpakai: 187500000,
  sisa_anggaran: 62500000,
  activities: [
    {
      id: 'act-1',
      rka_id: 'rka-2025-uuid',
      nama_kegiatan: 'Peningkatan Kompetensi Dosen & Partisipasi Ilmiah Nasional',
      indikator_kinerja: 'Jumlah keikutsertaan konferensi',
      triwulan: 2,
      status_pelaksanaan: 'TERLAKSANA',
      is_active: true,
    },
    {
      id: 'act-2',
      rka_id: 'rka-2025-uuid',
      nama_kegiatan: 'Review RPS, Lokakarya Kurikulum & Pemutakhiran CPMK',
      indikator_kinerja: '100% dokumen RPS terbarui',
      triwulan: 1,
      status_pelaksanaan: 'TERLAKSANA',
      is_active: true,
    },
  ],
  budget_items: [
    {
      id: 'pos-sppd-1',
      rka_id: 'rka-2025-uuid',
      kode_mata_anggaran: '5.2.1',
      nama_kegiatan: 'Perjalanan Dinas Dosen & Konferensi Ilmiah',
      kategori: 'OPERASIONAL',
      sumber_dana: 'RKAT_UNIVERSITAS',
      triwulan: 2,
      anggaran_alokasi: 85000000,
      anggaran_terpakai: 62500000,
      sisa_anggaran: 22500000,
      is_active: true,
    },
    {
      id: 'pos-kurikulum-2',
      rka_id: 'rka-2025-uuid',
      kode_mata_anggaran: '5.2.2',
      nama_kegiatan: 'Lokakarya Kurikulum & SPMI Pembelajaran',
      kategori: 'PENGEMBANGAN',
      sumber_dana: 'RKAT_UNIVERSITAS',
      triwulan: 1,
      anggaran_alokasi: 65000000,
      anggaran_terpakai: 65000000,
      sisa_anggaran: 0,
      is_active: true,
    },
    {
      id: 'pos-akreditasi-3',
      rka_id: 'rka-2025-uuid',
      kode_mata_anggaran: '5.2.3',
      nama_kegiatan: 'Persiapan Akreditasi Internasional & Fasilitas Lab',
      kategori: 'INVESTASI',
      sumber_dana: 'RKAT_UNIVERSITAS',
      triwulan: 3,
      anggaran_alokasi: 100000000,
      anggaran_terpakai: 60000000,
      sisa_anggaran: 40000000,
      is_active: true,
    },
  ],
};

test('normalizeServerRkaDocument memetakan top-level budget_items Go backend ke activities frontend agar pagu tidak Rp 0', () => {
  const normalized = normalizeServerRkaDocument(sampleServerDoc);
  assert.equal(normalized.tahun_anggaran, 2025);
  const allItems = (normalized.activities || []).flatMap((a) => a.budget_items || []);
  assert.equal(allItems.length, 3);

  const sppd = allItems.find((b) => b.id === 'pos-sppd-1');
  assert.ok(sppd, 'Pos 5.2.1 harus muncul pada dokumen RKA frontend');
  assert.equal(sppd.kode_pos, '5.2.1');
  assert.equal(sppd.nominal_anggaran, 85000000);
  assert.equal(sppd.sisa_anggaran, 22500000);

  const totalPagu = allItems.reduce((sum, b) => sum + b.nominal_anggaran, 0);
  assert.equal(totalPagu, 250000000);
});

test('syncServerBaselineRealizations menghasilkan realisasi awal dari anggaran_terpakai backend tanpa duplikasi', () => {
  const first = syncServerBaselineRealizations([sampleServerDoc], []);
  assert.equal(first.length, 3);
  const sppdReal = first.find((r) => r.rka_budget_item_id === 'pos-sppd-1');
  assert.equal(sppdReal?.nominal_realisasi, 62500000);

  const second = syncServerBaselineRealizations([sampleServerDoc], first);
  assert.equal(second.length, 3);
});

test('toBackendRkaPayload mengirim tahun_anggaran string dan top-level budget_items agar TripBudgetOptions ikut terbarui', () => {
  const normalized = normalizeServerRkaDocument(sampleServerDoc);
  // Simulasikan Kaprodi menaikkan pagu pos 5.2.1 dari 85 jt -> 110 jt
  const edited = {
    ...normalized,
    activities: (normalized.activities || []).map((a) => ({
      ...a,
      budget_items: (a.budget_items || []).map((b) =>
        b.id === 'pos-sppd-1' ? { ...b, nominal_anggaran: 110000000, harga_satuan: 110000000 } : b
      ),
    })),
  };

  const payload = toBackendRkaPayload(edited);
  assert.equal(typeof payload.tahun_anggaran, 'string');
  assert.equal(payload.tahun_anggaran, '2025');
  assert.equal(payload.pagu_total, 275000000);
  assert.equal(payload.budget_items.length, 3);

  const sppd = payload.budget_items.find((b) => b.id === 'pos-sppd-1');
  assert.equal(sppd?.kode_mata_anggaran, '5.2.1');
  assert.equal(sppd?.anggaran_alokasi, 110000000);
  assert.equal(sppd?.is_active, true);
});
