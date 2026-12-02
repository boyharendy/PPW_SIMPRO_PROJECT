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

test('SKPL Modul 7 (FR-28): Kepuasan Mitra menampilkan indeks kepuasan, tingkat respons, dan filter per program secara ringkas tanpa kartu duplikat', () => {
  const pageCode = readSrc('app/dashboard/kepuasan-mitra/page.tsx');
  assert.doesNotMatch(pageCode, /MitraSurveyAnalyticsCard/);
  assert.match(pageCode, /Rata-Rata Kepuasan/);
  assert.match(pageCode, /Tingkat Respons/);
  assert.match(pageCode, /Ikhtisar Undangan & Respons Mitra/);
});

test('SKPL Modul 8 (FR-30, FR-31, FR-32, NF-06): Publikasi mendukung siklus penuh, tanggal tahap, filter verifikasi mahasiswa, rekap status, & teruskan kinerja dosen', () => {
  const listCode = readSrc('app/dashboard/publikasi/page.tsx');
  const modalsCode = readSrc('app/dashboard/publikasi/[id]/PublicationActionModals.tsx');
  const detailCode = readSrc('app/dashboard/publikasi/[id]/page.tsx');
  const rekapCode = readSrc('app/dashboard/publikasi/rekap/page.tsx');

  // FR-30: REVISI dan DITOLAK tersedia pada tab tahapan publikasi + tanggal tahap & jenis bukti pada modal
  assert.match(listCode, /'REVISI'/);
  assert.match(listCode, /'DITOLAK'/);
  assert.match(modalsCode, /type="date"/);
  assert.match(modalsCode, /BUKTI_SUBMIT/);
  assert.match(modalsCode, /LOA/);

  // NF-06 & FR-31: Publikasi mahasiswa wajib TERVERIFIKASI sebelum masuk rekap resmi
  assert.match(rekapCode, /TERVERIFIKASI/);
  // FR-32: Rekap per status tahapan
  assert.match(rekapCode, /statusDistribution/);
  // FR-32: Publikasi dosen dapat diteruskan ke Data Kinerja Dosen (SIMPRO Manajemen Prodi)
  assert.match(detailCode, /Kinerja Dosen/);
});

test('SKPL Modul 9 & 10 (FR-35, NF-07, NF-13): Rekap Perjalanan Dinas per pelaksana & per komponen biaya, serta validasi/ekspor RKA', () => {
  const tripRekapCode = readSrc('app/dashboard/perjalanan-dinas/rekap/page.tsx');
  const breakdownPath = path.join(frontendSrcDir, 'components/perjalanan-dinas/TripRecapBreakdowns.tsx');
  assert.ok(fs.existsSync(breakdownPath), 'TripRecapBreakdowns.tsx harus tersedia');
  const breakdownCode = fs.readFileSync(breakdownPath, 'utf8');

  assert.match(tripRekapCode, /TripRecapBreakdowns/);
  assert.match(tripRekapCode, /Semua Pelaksana/);
  assert.doesNotMatch(breakdownCode, /Komparasi Biaya & Rekap Pelaksana/);
  assert.match(breakdownCode, /TRANSPORTASI/);
  assert.match(breakdownCode, /AKOMODASI/);
  assert.match(breakdownCode, /UANG_HARIAN/);

  const rkaRealisasiCode = readSrc('app/dashboard/rka/[tahun]/realisasi/page.tsx');
  const rkaVersiKerjaCode = readSrc('app/dashboard/rka/[tahun]/versi-kerja/page.tsx');
  assert.match(rkaRealisasiCode, /ExportMenu/);
  assert.match(rkaVersiKerjaCode, /validateRkaForApproval/);
});

test('SKPL Modul 11, 12, 13 (FR-42, FR-46, FR-49, FR-50): Rekap RPS & Evaluasi per semester/MK, eskalasi otomatis SLA aduan, dan kontak sukarela pelapor', () => {
  const rpsRekapCode = readSrc('app/dashboard/rps/rekap/page.tsx');
  const evalRekapCode = readSrc('app/dashboard/evaluasi-perkuliahan/rekap/page.tsx');
  const caseListCode = readSrc('components/aduan/CaseList.tsx');
  const lacakCode = readSrc('app/(public)/aduan/lacak/page.tsx');

  // FR-42: Filter per semester & status belum direvisi/diajukan pada Rekap RPS
  assert.match(rpsRekapCode, /selectedPeriod/);
  assert.match(rpsRekapCode, /PERLU_REVISI/);

  // FR-46: Rekap evaluasi perkuliahan per mata kuliah & per semester
  assert.match(evalRekapCode, /selectedPeriod/);
  assert.match(evalRekapCode, /Per Mata Kuliah/);

  // FR-49: Penanda eskalasi otomatis ke Kaprodi bila tenggat terlampaui
  assert.match(caseListCode, /Eskalasi Kaprodi/);

  // FR-50: Kontak sukarela pada utas tiket pelacakan aduan
  assert.match(lacakCode, /kontak_sukarela/);
});
