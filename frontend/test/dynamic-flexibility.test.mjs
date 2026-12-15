import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

test('referenceService exposes dynamic create methods for Courses, Periods, Classes, Partners, and Lecturers', () => {
  const refServiceCode = fs.readFileSync(
    path.join(frontendSrcDir, 'lib/api/services/reference.service.ts'),
    'utf8'
  );

  assert.match(refServiceCode, /\bcreateAcademicPeriod\s*:/);
  assert.match(refServiceCode, /\bcreateCourse\s*:/);
  assert.match(refServiceCode, /\bcreateCourseClass\s*:/);
  assert.match(refServiceCode, /\bcreatePartner\s*:/);
  assert.match(refServiceCode, /\bcreateLecturer\s*:/);
});

test('Governance feature forms provide flexible add/custom controls instead of rigid seed-only dropdowns', () => {
  const rpsAjukan = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/rps/ajukan/page.tsx'),
    'utf8'
  );
  const rpsDetail = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/rps/[id]/page.tsx'),
    'utf8'
  );
  const evalList = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/evaluasi-perkuliahan/page.tsx'),
    'utf8'
  );
  const evalForm = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/evaluasi-perkuliahan/[kelasId]/page.tsx'),
    'utf8'
  );
  const tripCreate = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/perjalanan-dinas/baru/page.tsx'),
    'utf8'
  );
  const pubCreate = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/publikasi/baru/page.tsx'),
    'utf8'
  );
  const rkaWorking = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/rka/[tahun]/versi-kerja/page.tsx'),
    'utf8'
  );
  const peranPage = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/pengaturan/peran/page.tsx'),
    'utf8'
  );
  const aduanDetail = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/kelola/aduan/[id]/page.tsx'),
    'utf8'
  );

  // RPS Ajukan: can create new course & period, pick real file, and add improvement plan rows
  assert.match(rpsAjukan, /createCourse|QuickReferenceModal/);
  assert.match(rpsAjukan, /createAcademicPeriod|QuickReferenceModal/);
  assert.match(rpsAjukan, /type="file"/);
  assert.match(rpsAjukan, /handleAddRencana|Tambah Tindak Lanjut/);

  // RPS Detail: can upload revised version and add lecturer reviewer
  assert.match(rpsDetail, /updateSubmission|Perbarui Versi/);
  assert.match(rpsDetail, /createLecturer|Tambah Dosen/);

  // Evaluasi Perkuliahan: can add new class & dynamically add/edit/remove CPMK rows
  assert.match(evalList, /createCourseClass|Tambah Kelas/);
  assert.match(evalForm, /handleAddCpmk|Tambah CPMK/);

  // Perjalanan Dinas, Publikasi, Pengaturan Peran, Aduan: can add new lecturer/staff dynamically
  assert.match(tripCreate, /createLecturer|onAddLecturer/);
  assert.match(pubCreate, /createLecturer|Tambah Dosen/);
  assert.match(pubCreate, /setDoi|doi/i);
  assert.match(peranPage, /createLecturer|Tambah Personel|Tambah Dosen/);
  assert.match(aduanDetail, /createLecturer|Tambah Pejabat/);

  // RKA Versi Kerja: can add/delete/edit activity items directly
  assert.match(rkaWorking, /handleAddKegiatan|Tambah Butir Kegiatan/);
});
