import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getStatusColor, getStatusLabel } from '../src/lib/utils.ts';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('Status aduan yang didisposisikan punya label dan warna', () => {
  assert.equal(getStatusLabel('DIDISPOSISIKAN'), 'Didisposisikan');
  assert.match(getStatusColor('DIDISPOSISIKAN'), /amber/);
});

test('Undangan tanpa status dianggap belum dikirim, dan NIM ikut disimpan', () => {
  const service = read('lib/api/services/survey.service.ts');
  assert.match(service, /\? 'DIISI'\s+: 'DIBUAT'/);
  assert.match(service, /nim: data\.nim/);
  assert.doesNotMatch(read('app/dashboard/kepuasan-mitra/pengiriman/CreateInvitationModal.tsx'), /\|\| '1201220000'/);
});

test('Form data referensi menampilkan galat dari server', () => {
  const modals = read('components/srms/QuickReferenceModals.tsx');
  assert.equal(modals.match(/setError\(errorText\(err/g)?.length, 4);
  assert.equal(modals.match(/role="alert"/g)?.length, 4);
});
