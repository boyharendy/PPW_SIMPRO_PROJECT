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

test('Pengajuan Perjalanan Dinas mencakup input Nomor Surat Tugas, mewajibkan keempat komponen biaya, dan meload RKA ternormalisasi', () => {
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

test('Halaman Laporan menampilkan Tenggat Pelaporan, mewajibkan Foto Kegiatan, mendukung berkas Laporan, & CompletenessModal menampilkan checklist bukti', () => {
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

test('Rekap Perjalanan Dinas mendukung filter Per Pelaksana & Periode, menampilkan nama asli peserta, tanpa kartu duplikat di atas tabel', () => {
  const rekapCode = readSrc('app/dashboard/perjalanan-dinas/rekap/page.tsx');
  const serviceCode = readSrc('lib/api/services/trip.service.ts');
  const utilsCode = readSrc('lib/trip-utils.ts');

  assert.match(rekapCode, /selectedPelaksana/);
  assert.match(rekapCode, /selectedQuarter/);
  // Ekspor memuat tabel yang tampil (per perjalanan / per komponen) sesuai filter.
  assert.match(rekapCode, /<ExportMenu serverRender filename=/);
  assert.match(rekapCode, /getTripParticipantsDisplay/);
  assert.match(rekapCode, /COMPONENTS/);
  // Pastikan nama_peserta dari backend dipetakan agar tidak tampil UUID mentah
  assert.match(serviceCode, /nama_peserta/);

  // isTripIncomplete mengecek FOTO_KEGIATAN untuk status DILAPORKAN
  assert.match(utilsCode, /FOTO_KEGIATAN/);
});

test('Tabel & Modal Persetujuan Perjalanan Dinas menampilkan nama lengkap pelaksana (bukan UUID) dan mempertahankan label +n anggota rombongan', () => {
  const columnsCode = readSrc('components/perjalanan-dinas/tripTableColumns.tsx');
  const modalCode = readSrc('components/perjalanan-dinas/TripApprovalModal.tsx');
  const utilsCode = readSrc('lib/trip-utils.ts');
  const serviceCode = readSrc('lib/api/services/trip.service.ts');
  const pageCode = readSrc('app/dashboard/perjalanan-dinas/page.tsx');

  // Kolom Pelaksana tetap mempertahankan format ringkas +n anggota rombongan
  assert.match(columnsCode, /\+\{participantCount - 1\} anggota rombongan/);
  assert.match(columnsCode, /getTripLeadName\(row,\s*userNames\)/);

  // Modal Persetujuan memakai lookup nama dosen/peserta
  assert.match(modalCode, /useLecturers/);
  assert.match(modalCode, /getTripParticipantsDisplay\(trip,\s*resolvedUserNames\)/);

  // Halaman utama meneruskan peta nama ke tabel dan modal persetujuan
  assert.match(pageCode, /userNameMap/);

  // Service & utils memetakan nama_pengaju/nama_peserta dan lookup ID persona/dosen
  assert.match(serviceCode, /nama_pengaju/);
  assert.match(utilsCode, /resolveTripUserName/);
  assert.doesNotMatch(utilsCode, /a0000000-0000-0000-0000-0000000000/, 'nama orang tidak boleh ditulis di kode');
});

test('Header search menampilkan empty state saat modul tidak ditemukan & pencarian Perjalanan Dinas mendukung nama pelaksana/anggota dengan input lebar', () => {
  const headerCode = readSrc('components/layout/Header.tsx');
  const pageCode = readSrc('app/dashboard/perjalanan-dinas/page.tsx');

  assert.match(headerCode, /searchFocused && searchQuery\.trim\(\)\.length > 0/);
  assert.match(headerCode, /Modul\/fitur tidak ditemukan/);

  assert.match(pageCode, /getTripParticipantsDisplay\(d,\s*userNameMap\)/);
  assert.match(pageCode, /sm:w-\[360px\]/);
});

test('Detail Perjalanan Dinas menampilkan tombol Edit Pengajuan hanya untuk status DRAF, DIAJUKAN, atau PERLU_REVISI dan halaman /[id]/edit mengarahkan kembali ke detail', () => {
  const detailCode = readSrc('app/dashboard/perjalanan-dinas/[id]/page.tsx');
  const editCode = readSrc('app/dashboard/perjalanan-dinas/[id]/edit/page.tsx');
  const formHookCode = readSrc('components/perjalanan-dinas/useTripForm.ts');
  const utilsCode = readSrc('lib/trip-utils.ts');
  const serviceCode = readSrc('lib/api/services/trip.service.ts');

  // Tombol Edit Pengajuan memakai guard isTripEditable dan menuju /[id]/edit
  assert.match(detailCode, /isTripEditable\(trip\)/);
  assert.match(detailCode, /Edit Pengajuan/);
  assert.match(detailCode, /\/dashboard\/perjalanan-dinas\/\$\{trip\.id\}\/edit/);

  // isTripEditable hanya mengizinkan DRAF, DIAJUKAN, PERLU_REVISI
  assert.match(utilsCode, /trip\.status === 'DRAF' \|\| trip\.status === 'DIAJUKAN' \|\| trip\.status === 'PERLU_REVISI'/);

  // Halaman edit memakai useTripForm + komponen form yang sudah ada
  assert.match(editCode, /useTripForm/);
  assert.match(editCode, /TripInfoSection/);
  assert.match(editCode, /TripCostEstimateSection/);
  assert.match(editCode, /Simpan Perubahan/);

  // Simpan perubahan memanggil updateTrip tanpa double-submit & kembali ke halaman detail
  assert.match(serviceCode, /submitAfterUpdate/);
  assert.match(formHookCode, /router\.push\(`\/dashboard\/perjalanan-dinas\/\$\{editingTrip\.id\}`\)/);
});
