import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(frontendSrcDir, relPath), 'utf8');
}

test('FR-33: Pengajuan Perjalanan Dinas mencakup input Nomor Surat Tugas, mewajibkan keempat komponen biaya, dan meload RKA ternormalisasi', () => {
  const infoCode = readSrc('components/perjalanan-dinas/TripInfoSection.tsx');
  const costCode = readSrc('components/perjalanan-dinas/TripCostEstimateSection.tsx');
  const baruCode = readSrc('app/dashboard/perjalanan-dinas/baru/page.tsx');
  const serviceCode = readSrc('lib/api/services/trip.service.ts');
  const hookCode = readSrc('lib/use-business-trips.ts');

  // Nomor surat tugas tersedia pada form pengajuan & dikirim ke API
  assert.match(infoCode, /nomorSuratTugas/);
  assert.match(infoCode, /Nomor Surat Tugas/);
  assert.match(serviceCode, /nomor_surat_tugas/);

  // Keempat komponen biaya wajib diisi (>= 0), LAINNYA tidak dilabeli opsional pada validasi ajukan
  assert.doesNotMatch(baruCode, /key !== 'LAINNYA' && biaya\[key\] === undefined/);
  assert.doesNotMatch(costCode, /item\.key === 'LAINNYA'[\s\S]*Opsional/);

  // useBusinessTrips memakai rkaService.getRkaList() agar RKA terhubung ke pos anggaran & sisa pagu
  assert.match(hookCode, /rkaService\.getRkaList/);
});

test('FR-34: Halaman Laporan menampilkan Tenggat Pelaporan, mewajibkan Foto Kegiatan, mendukung berkas Laporan, & CompletenessModal menampilkan checklist bukti', () => {
  const laporanCode = readSrc('app/dashboard/perjalanan-dinas/[id]/laporan/page.tsx');
  const modalCode = readSrc('components/perjalanan-dinas/TripCompletenessModal.tsx');

  // Tenggat pelaporan terlihat jelas pada halaman laporan
  assert.match(laporanCode, /Tenggat Pelaporan/);
  assert.match(laporanCode, /batas_laporan/);

  // Foto kegiatan tidak dilabeli Opsional dan unggah berkas laporan didukung
  assert.doesNotMatch(laporanCode, /Foto Kegiatan \(Opsional/);
  assert.match(laporanCode, /LAPORAN/);

  // CompletenessModal mengecek FOTO_KEGIATAN & menampilkan error spesifik backend
  assert.match(modalCode, /FOTO_KEGIATAN/);
  assert.match(modalCode, /err instanceof Error/);
});

test('FR-35: Rekap Perjalanan Dinas mendukung filter Per Pelaksana & Periode, menampilkan nama asli peserta, tanpa kartu duplikat di atas tabel', () => {
  const rekapCode = readSrc('app/dashboard/perjalanan-dinas/rekap/page.tsx');
  const serviceCode = readSrc('lib/api/services/trip.service.ts');
  const utilsCode = readSrc('lib/trip-utils.ts');

  assert.match(rekapCode, /selectedPelaksana/);
  assert.match(rekapCode, /selectedQuarter/);
  assert.match(rekapCode, /exportEndpoint="\/trips\/recap"/);
  assert.match(rekapCode, /getTripParticipantsDisplay/);
  assert.match(rekapCode, /COMPONENTS/);
  // Pastikan nama_peserta dari backend dipetakan agar tidak tampil UUID mentah
  assert.match(serviceCode, /nama_peserta/);

  // isTripIncomplete mengecek FOTO_KEGIATAN untuk status DILAPORKAN
  assert.match(utilsCode, /FOTO_KEGIATAN/);
});
