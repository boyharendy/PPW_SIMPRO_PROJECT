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

test('Kepuasan Mitra menampilkan indeks kepuasan, tingkat respons, dan filter per program secara ringkas tanpa kartu duplikat', () => {
  const pageCode = readSrc('app/dashboard/kepuasan-mitra/page.tsx');
  const recapPanel = readSrc('components/kepuasan-mitra/SurveyRecapPanel.tsx');
  assert.doesNotMatch(pageCode, /MitraSurveyAnalyticsCard/);
  assert.match(pageCode, /SurveyRecapPanel/);
  assert.match(pageCode, /Ikhtisar Undangan & Respons Mitra/);
  // indeks keseluruhan, per aspek, per mitra, tren antar periode, dan tingkat respons
  assert.match(recapPanel, /Indeks keseluruhan/);
  assert.match(recapPanel, /Per aspek penilaian/);
  assert.match(recapPanel, /Per mitra/);
  assert.match(recapPanel, /Tren antar periode/);
  assert.match(recapPanel, /Tingkat respons/);
  // FR-28: indeks per program
  assert.match(recapPanel, /title="Per program"/);
  assert.match(recapPanel, /skor_per_program/);
});

test('Rekap Kepuasan Mitra membedakan belum ada instrumen dari gagal dimuat', () => {
  const pageCode = readSrc('app/dashboard/kepuasan-mitra/page.tsx');
  const recapPanel = readSrc('components/kepuasan-mitra/SurveyRecapPanel.tsx');
  assert.match(recapPanel, /failed && !recap \?[\s\S]*?Rekap belum dapat dimuat/);
  assert.match(recapPanel, /templates\.length === 0 \?[\s\S]*?Belum ada instrumen kuesioner/);
  assert.match(pageCode, /failed=\{Boolean\(notice\)\}/);
});

test('Publikasi mendukung siklus penuh, tanggal tahap, filter verifikasi mahasiswa, rekap status, & teruskan kinerja dosen', () => {
  const listCode = readSrc('app/dashboard/publikasi/page.tsx');
  const modalsCode = readSrc('app/dashboard/publikasi/[id]/PublicationActionModals.tsx');
  const detailCode = readSrc('app/dashboard/publikasi/[id]/page.tsx');
  const rekapCode = readSrc('app/dashboard/publikasi/rekap/page.tsx');

  // REVISI dan DITOLAK tersedia pada tab tahapan publikasi + tanggal tahap & jenis bukti pada modal
  assert.match(listCode, /'REVISI'/);
  assert.match(listCode, /'DITOLAK'/);
  assert.match(modalsCode, /type="date"/);
  assert.match(modalsCode, /BUKTI_SUBMIT/);
  assert.match(modalsCode, /LOA/);

  // Publikasi mahasiswa wajib TERVERIFIKASI sebelum masuk rekap resmi
  assert.match(rekapCode, /TERVERIFIKASI/);
  // Rekap per status tahapan (via dropdown distribusi publikasi)
  assert.match(rekapCode, /buildPublicationDistribution/);
  assert.match(rekapCode, /'STATUS'/);
  // Publikasi dosen dapat diteruskan ke Data Kinerja Dosen (SIMPRO Manajemen Prodi)
  assert.match(detailCode, /Kinerja Dosen/);
});

test('Perjalanan Dinas & RKA: Rekap Perjalanan Dinas per pelaksana & per komponen biaya, serta validasi/ekspor RKA', () => {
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

test('RPS, Evaluasi & Aduan: Rekap RPS & Evaluasi per semester/MK, eskalasi otomatis SLA aduan, dan kontak sukarela pelapor', () => {
  const rpsRekapCode = readSrc('app/dashboard/rps/rekap/page.tsx');
  const evalRekapCode = readSrc('app/dashboard/evaluasi-perkuliahan/rekap/page.tsx');
  const caseListCode = readSrc('components/aduan/CaseList.tsx');
  const lacakCode = readSrc('app/(public)/aduan/lacak/page.tsx');

  // Filter per semester & status belum direvisi/diajukan pada Rekap RPS
  assert.match(rpsRekapCode, /selectedPeriod/);
  assert.match(rpsRekapCode, /PERLU_REVISI/);

  // Rekap evaluasi perkuliahan per mata kuliah & per semester
  assert.match(evalRekapCode, /selectedPeriod/);
  assert.match(evalRekapCode, /Per Mata Kuliah/);

  // Penanda eskalasi otomatis ke Kaprodi bila tenggat terlampaui
  assert.match(caseListCode, /Eskalasi Kaprodi/);

  // Kontak sukarela pada utas tiket pelacakan aduan
  assert.match(lacakCode, /kontak_sukarela/);
});
