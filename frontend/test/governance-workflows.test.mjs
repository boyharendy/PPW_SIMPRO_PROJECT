import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_SRC = path.resolve(import.meta.dirname, '..', 'src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
}

test('Kepuasan Mitra: Aktivasi fleksibel berbobot > 0, kunci instrumen berespons, & aksi VOID respons manual', () => {
  const instrumenDetail = readSrc('app/dashboard/kepuasan-mitra/instrumen/[id]/page.tsx');
  const mitraDashboard = readSrc('app/dashboard/kepuasan-mitra/page.tsx');

  assert.doesNotMatch(
    instrumenDetail,
    /handleActivate[\s\S]{0,160}totalBobot\s*!==\s*100/,
    'Aktivasi template tidak boleh memblokir bobot selama >= 1 aspek aktif berbobot > 0'
  );
  assert.match(
    instrumenDetail,
    /total_responden/,
    'Template yang sudah memiliki respons harus terkunci dari perubahan aspek'
  );
  assert.match(
    mitraDashboard,
    /voidResponse/,
    'Koordinator dapat membatalkan (VOID) respons hasil INPUT_KOORDINATOR'
  );
});

test('Publikasi: Kaprodi dapat menetapkan reviewer internal dan mengganti dosen verifikator publikasi mahasiswa', () => {
  const pubDetail = readSrc('app/dashboard/publikasi/[id]/page.tsx');
  assert.match(
    pubDetail,
    /assignVerifier/,
    'Alur P3 / PUT /publications/{id}/verifier: Kaprodi dapat mengganti dosen verifikator dari halaman detail publikasi'
  );
  assert.match(
    pubDetail,
    /\(isPublisher\s*\|\|\s*isKaprodi\)/,
    'Kaprodi juga berwenang menetapkan reviewer internal publikasi'
  );
});

test('Perjalanan Dinas: Pemisahan tugas konfirmasi kelengkapan perjalanan dinas', () => {
  const tripDetail = readSrc('app/dashboard/perjalanan-dinas/[id]/page.tsx');
  assert.match(
    tripDetail,
    /canVerifyCompleteness/,
    'Admin Prodi pengaju/pelaksana tidak boleh memverifikasi perjalanannya sendiri; Kaprodi mengambil alih saat konflik'
  );
});

test('RKA: Admin Prodi & Kaprodi dapat menyusun draf/versi kerja RKA, dan Kaprodi dapat menutup RKA akhir tahun', () => {
  const rkaList = readSrc('app/dashboard/rka/page.tsx');
  const rkaDetail = readSrc('app/dashboard/rka/[tahun]/page.tsx');
  const rkaVersiKerja = readSrc('app/dashboard/rka/[tahun]/versi-kerja/page.tsx');
  const rkaService = readSrc('lib/api/services/rka.service.ts');

  assert.match(rkaList, /ADMIN_PRODI/, 'Admin Prodi berhak membuat dokumen RKA tahun anggaran baru');
  assert.match(rkaVersiKerja, /ADMIN_PRODI/, 'Admin Prodi berhak menyusun dan mengajukan versi kerja RKA');
  assert.match(rkaDetail, /closeRka/, 'Kaprodi dapat menutup RKA aktif (AKTIF -> DITUTUP)');
  assert.match(rkaService, /closeRka\s*:/, 'rkaService menyediakan metode closeRka');
});

test('Review RPS: Checklist 3 hasil termasuk TIDAK_SESUAI, pengesahan hanya dari DISETUJUI, & sembunyikan review sebelum SELESAI', () => {
  const rpsReview = readSrc('app/dashboard/rps/review/[id]/page.tsx');
  const rpsDetail = readSrc('app/dashboard/rps/[id]/page.tsx');

  assert.match(
    rpsReview,
    /onChange=\{\(\)\s*=>\s*handleUpdatePilar\(p\.komponen,\s*'hasil',\s*'TIDAK_SESUAI'\)\}/,
    'Reviewer dapat memilih hasil TIDAK_SESUAI selain SESUAI dan PERLU_PERBAIKAN'
  );
  assert.doesNotMatch(
    rpsDetail,
    /canRatify\s*=[^\n]*DIREVIEW/,
    'Kaprodi hanya dapat mengesahkan RPS dari status DISETUJUI, bukan saat masih DIREVIEW'
  );
  assert.match(
    rpsDetail,
    /canViewReviewDetails/,
    'Dosen pengampu tidak dapat melihat isi review sebelum review berstatus SELESAI'
  );
});

test('Evaluasi Perkuliahan: Formulir evaluasi perkuliahan mewajibkan penjelasan_kesesuaian bila kesesuaian RPS bukan SESUAI', () => {
  const evalForm = readSrc('app/dashboard/evaluasi-perkuliahan/[kelasId]/page.tsx');
  assert.match(
    evalForm,
    /penjelasan_kesesuaian/,
    'Payload evaluasi memuat kolom penjelasan_kesesuaian'
  );
  assert.match(
    evalForm,
    /kesesuaianRps\s*!==\s*'SESUAI'/,
    'Input penjelasan kesesuaian muncul dan wajib diisi saat pelaksanaan tidak sepenuhnya SESUAI'
  );
});
