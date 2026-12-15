import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_SRC = path.resolve(import.meta.dirname, '..', 'src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
}

test('UI Profesional 1: Halaman fitur mutu & tata kelola bebas dari badge redundan Mode Kaprodi/Dosen/Pantau, Otoritas Kaprodi, dan Snapshot Read-Only', () => {
  const files = [
    'app/dashboard/kepuasan-mitra/page.tsx',
    'app/dashboard/kepuasan-mitra/instrumen/page.tsx',
    'app/dashboard/kepuasan-mitra/pengiriman/page.tsx',
    'app/dashboard/publikasi/[id]/page.tsx',
    'app/dashboard/perjalanan-dinas/page.tsx',
    'app/dashboard/perjalanan-dinas/persetujuan/page.tsx',
    'app/dashboard/rka/page.tsx',
    'app/dashboard/rka/[tahun]/versi/[nomor]/page.tsx',
  ];

  for (const rel of files) {
    const src = readSrc(rel);
    assert.doesNotMatch(
      src,
      /Mode Pantau|Mode Kaprodi|Mode Admin Prodi|Mode Dosen|Otoritas Kaprodi|Snapshot Read-Only/,
      `${rel} masih memuat badge peran/status baca-saja redundan`
    );
  }
});

test('UI Profesional 2: Tidak menampilkan raw database ID di subtitle header atau tabel audit', () => {
  const tripDetail = readSrc('app/dashboard/perjalanan-dinas/[id]/page.tsx');
  const pubDetail = readSrc('app/dashboard/publikasi/[id]/page.tsx');
  const peranPage = readSrc('app/dashboard/pengaturan/peran/page.tsx');

  assert.doesNotMatch(tripDetail, /ID:\s*\$\{trip\.id\}|ID:\s*\{id\}/);
  assert.doesNotMatch(pubDetail, /ID:\s*\$\{pub\.id\}/);
  assert.doesNotMatch(peranPage, /\(\{r\.record_id\}\)/);
});

test('UI Profesional 3: Bebas dari dropdown debug Simulasi Triwulan dan kartu informasi duplikat di halaman yang sama', () => {
  const rkaSerapan = readSrc('app/dashboard/rka/[tahun]/serapan/page.tsx');
  const instrumenDetail = readSrc('app/dashboard/kepuasan-mitra/instrumen/[id]/page.tsx');
  const rkaVersionSummary = readSrc('components/rka/RkaVersionSummarySection.tsx');
  const aduanForm = readSrc('app/dashboard/aduan/page.tsx');

  assert.doesNotMatch(rkaSerapan, /Simulasi\s+\{tw\}|Acuan Triwulan:/);
  assert.doesNotMatch(instrumenDetail, /Validasi Total Bobot|Anda berada pada mode pantau/);
  assert.doesNotMatch(rkaVersionSummary, /Riwayat Versi Dokumen/);
  assert.doesNotMatch(aduanForm, /Jaminan Kerahasiaan Pelapor/);
});

test('UI Profesional 4: Bebas dari banner tutorial penjelasan tombol dan tag mikro berulang di tiap baris form', () => {
  const tripCost = readSrc('components/perjalanan-dinas/TripCostEstimateSection.tsx');
  const tripDocs = readSrc('components/perjalanan-dinas/TripDocumentUploadSection.tsx');
  const rkaStatus = readSrc('components/rka/RkaDetailStatusSection.tsx');
  const rkaRealisasi = readSrc('app/dashboard/rka/[tahun]/realisasi/page.tsx');
  const rkaList = readSrc('app/dashboard/rka/page.tsx');

  assert.doesNotMatch(tripCost, /Wajib ≥ 0|Semua komponen wajib diisi/);
  assert.doesNotMatch(tripDocs, /<span[^>]*>Opsional<\/span>/);
  assert.doesNotMatch(rkaStatus, /pengeditan langsung butir kegiatan/);
  assert.doesNotMatch(rkaRealisasi, /Integrasi Otomatis Perjalanan Dinas:/);
  assert.doesNotMatch(rkaList, /Dokumen RKA baru akan dibuat dengan status/);
});

test('UI Profesional 5: Label form laporan perjalanan & pengaturan mutu bersih tanpa tombol simpan ganda', () => {
  const tripLaporan = readSrc('app/dashboard/perjalanan-dinas/[id]/laporan/page.tsx');
  const pengaturanMutu = readSrc('app/dashboard/pengaturan/mutu/page.tsx');

  assert.doesNotMatch(tripLaporan, /1\. Realisasi Biaya|2\. Uraian Laporan|Wajib — PNG\/JPG/);
  assert.doesNotMatch(pengaturanMutu, /Simpan Pengaturan[\s\S]*Simpan Perubahan/);
  assert.doesNotMatch(pengaturanMutu, /Sebagai <strong>Admin Prodi<\/strong>/);
});
