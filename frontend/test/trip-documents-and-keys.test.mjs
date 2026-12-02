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

test('Perjalanan Dinas: trip.service menjamin ID unik untuk costs/participants/proofs dan mendukung upload dokumen', () => {
  const serviceCode = readSrc('lib/api/services/trip.service.ts');
  assert.match(serviceCode, /cost-\$\{c\.komponen\}-\$\{idx\}/);
  assert.match(serviceCode, /uploadProof/);
});

test('Perjalanan Dinas Detail: baris tabel biaya memiliki fallback key unik & TripProofList mendukung unggah dokumen tambahan', () => {
  const detailCode = readSrc('app/dashboard/perjalanan-dinas/[id]/page.tsx');
  const proofListCode = readSrc('components/perjalanan-dinas/TripProofList.tsx');

  assert.match(detailCode, /key=\{b\.id \|\| `\$\{b\.komponen\}-\$\{idx\}`\}/);
  assert.match(proofListCode, /onUploaded|canUpload/);
});

test('Perjalanan Dinas Pengajuan/Edit (/baru): menyediakan komponen penambahan dokumen pendukung & mengunggahnya sebelum submit', () => {
  const baruCode = readSrc('app/dashboard/perjalanan-dinas/baru/page.tsx');
  const uploadSectionPath = path.join(frontendSrcDir, 'components/perjalanan-dinas/TripDocumentUploadSection.tsx');
  assert.ok(fs.existsSync(uploadSectionPath), 'TripDocumentUploadSection.tsx harus tersedia');

  const uploadSectionCode = fs.readFileSync(uploadSectionPath, 'utf8');
  assert.match(baruCode, /TripDocumentUploadSection/);
  assert.match(baruCode, /pendingDocs/);
  assert.match(uploadSectionCode, /Dokumen Pendukung/);
  assert.match(uploadSectionCode, /SURAT_UNDANGAN/);
  assert.match(uploadSectionCode, /SURAT_TUGAS/);
  assert.match(uploadSectionCode, /\.pdf,\.jpg,\.jpeg,\.png,\.docx,\.xlsx/);
});
