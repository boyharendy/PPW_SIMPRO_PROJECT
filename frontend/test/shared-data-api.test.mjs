import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(import.meta.dirname, '../src');
const read = (rel) => fs.readFileSync(path.join(src, rel), 'utf8');

// Data fitur 7–13 harus tersimpan di database lewat backend agar terlihat oleh semua pengguna,
// bukan di localStorage satu browser.
const services = [
  'lib/api/services/survey.service.ts',
  'lib/api/services/evaluation.service.ts',
  'lib/api/services/rka.service.ts',
  'lib/api/services/reference.service.ts',
  'lib/api/services/admin.service.ts',
];
const pages = [
  'app/(public)/mitra/isi/[token]/page.tsx',
  'app/dashboard/kepuasan-mitra/page.tsx',
  'app/dashboard/kepuasan-mitra/pengiriman/page.tsx',
];

test('Service & halaman fitur 7–13 tidak menyimpan data ke localStorage atau data contoh', () => {
  for (const rel of [...services, ...pages]) {
    const content = read(rel);
    assert.equal(content.includes('storage-sync'), false, `${rel} tidak boleh memakai storageSync`);
    assert.equal(content.includes('saveResponseLocal'), false, `${rel} tidak boleh menyimpan respons lokal`);
    assert.equal(/from '@\/lib\/mock-data'/.test(content), false, `${rel} tidak boleh memakai data contoh`);
  }
});

test('RKA dikirim lengkap ke backend (workflow_state) dan memakai ID UUID', () => {
  const rka = read('lib/api/services/rka.service.ts');
  assert.ok(rka.includes('workflow_state: doc'), 'perubahan RKA harus menyimpan keadaan dokumen lengkap');
  assert.ok(rka.includes('randomUUID'), 'ID dokumen/versi RKA harus UUID');
  assert.ok(read('components/rka/RkaActivityFormModal.tsx').includes('crypto.randomUUID()'));
});

test('Respons survei mitra dibaca dari endpoint backend', () => {
  assert.ok(read('lib/api/endpoints.ts').includes("RESPONSES: '/surveys/responses'"));
  assert.ok(read('lib/api/services/survey.service.ts').includes('API_ENDPOINTS.SURVEYS.RESPONSES'));
});
