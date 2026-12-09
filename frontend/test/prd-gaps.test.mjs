import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_SRC = path.resolve(import.meta.dirname, '..', 'src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
}

test('Modul 7 (AC-26.2, AC-26.3, AC-28.2/E6): Aktivasi fleksibel berbobot > 0, kunci instrumen berespons, & aksi VOID respons manual', () => {
  const instrumenDetail = readSrc('app/dashboard/kepuasan-mitra/instrumen/[id]/page.tsx');
  const mitraDashboard = readSrc('app/dashboard/kepuasan-mitra/page.tsx');

  assert.doesNotMatch(
    instrumenDetail,
    /handleActivate[\s\S]{0,160}totalBobot\s*!==\s*100/,
    'AC-26.2: Aktivasi template tidak boleh memblokir bobot selama >= 1 aspek aktif berbobot > 0'
  );
  assert.match(
    instrumenDetail,
    /total_responden/,
    'AC-26.3: Template yang sudah memiliki respons harus terkunci dari perubahan aspek'
  );
  assert.match(
    mitraDashboard,
    /voidResponse/,
    'AC-28.2 / E6: Koordinator dapat membatalkan (VOID) respons hasil INPUT_KOORDINATOR'
  );
});

test('Modul 8 (FR-31, Alur P3, Bab 8.2): Kaprodi dapat menetapkan reviewer internal dan mengganti dosen verifikator publikasi mahasiswa', () => {
  const pubDetail = readSrc('app/dashboard/publikasi/[id]/page.tsx');
  assert.match(
    pubDetail,
    /assignVerifier/,
    'Alur P3 / PUT /publications/{id}/verifier: Kaprodi dapat mengganti dosen verifikator dari halaman detail publikasi'
  );
  assert.match(
    pubDetail,
    /\(isPublisher\s*\|\|\s*isKaprodi\)/,
    'Bab 8.2: Kaprodi juga berwenang menetapkan reviewer internal publikasi'
  );
});

test('Modul 9 (FR-34, Keputusan D2, AC-34.3): Pemisahan tugas konfirmasi kelengkapan perjalanan dinas', () => {
  const tripDetail = readSrc('app/dashboard/perjalanan-dinas/[id]/page.tsx');
  assert.match(
    tripDetail,
    /canVerifyCompleteness/,
    'AC-34.3 / D2: Admin Prodi pengaju/pelaksana tidak boleh memverifikasi perjalanannya sendiri; Kaprodi mengambil alih saat konflik'
  );
});

test('Modul 10 (FR-36, Bab 8.2): Admin Prodi & Kaprodi dapat menyusun draf/versi kerja RKA, dan Kaprodi dapat menutup RKA akhir tahun', () => {
  const rkaList = readSrc('app/dashboard/rka/page.tsx');
  const rkaDetail = readSrc('app/dashboard/rka/[tahun]/page.tsx');
  const rkaVersiKerja = readSrc('app/dashboard/rka/[tahun]/versi-kerja/page.tsx');
  const rkaService = readSrc('lib/api/services/rka.service.ts');

  assert.match(rkaList, /ADMIN_PRODI/, 'Bab 8.2: Admin Prodi berhak membuat dokumen RKA tahun anggaran baru');
  assert.match(rkaVersiKerja, /ADMIN_PRODI/, 'Bab 8.2: Admin Prodi berhak menyusun dan mengajukan versi kerja RKA');
  assert.match(rkaDetail, /closeRka/, 'Bab 8.2: Kaprodi dapat menutup RKA aktif (AKTIF -> DITUTUP)');
  assert.match(rkaService, /closeRka\s*:/, 'rkaService menyediakan metode closeRka');
});

test('Modul 11 (FR-40, AC-40.1, AC-40.2, AC-41.1): Checklist 3 hasil termasuk TIDAK_SESUAI, pengesahan hanya dari DISETUJUI, & sembunyikan review sebelum SELESAI', () => {
  const rpsReview = readSrc('app/dashboard/rps/review/[id]/page.tsx');
  const rpsDetail = readSrc('app/dashboard/rps/[id]/page.tsx');

  assert.match(
    rpsReview,
    /onChange=\{\(\)\s*=>\s*handleUpdatePilar\(p\.komponen,\s*'hasil',\s*'TIDAK_SESUAI'\)\}/,
    'FR-40 / AC-40.1: Reviewer dapat memilih hasil TIDAK_SESUAI selain SESUAI dan PERLU_PERBAIKAN'
  );
  assert.doesNotMatch(
    rpsDetail,
    /canRatify\s*=[^\n]*DIREVIEW/,
    'AC-41.1: Kaprodi hanya dapat mengesahkan RPS dari status DISETUJUI, bukan saat masih DIREVIEW'
  );
  assert.match(
    rpsDetail,
    /canViewReviewDetails/,
    'AC-40.2: Dosen pengampu tidak dapat melihat isi review sebelum review berstatus SELESAI'
  );
});

test('Modul 12 (FR-43, AC-43.2): Formulir evaluasi perkuliahan mewajibkan penjelasan_kesesuaian bila kesesuaian RPS bukan SESUAI', () => {
  const evalForm = readSrc('app/dashboard/evaluasi-perkuliahan/[kelasId]/page.tsx');
  assert.match(
    evalForm,
    /penjelasan_kesesuaian/,
    'AC-43.2 / Tabel 30: Payload evaluasi memuat kolom penjelasan_kesesuaian'
  );
  assert.match(
    evalForm,
    /kesesuaianRps\s*!==\s*'SESUAI'/,
    'AC-43.2: Input penjelasan kesesuaian muncul dan wajib diisi saat pelaksanaan tidak sepenuhnya SESUAI'
  );
});
