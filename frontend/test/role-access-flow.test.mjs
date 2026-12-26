import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canAccess } from '../src/lib/navigation.ts';
import { CANONICAL_ROLES, selectableRoles } from '../src/lib/types.ts';

const ID = 'a0000000-0000-0000-0000-000000000001';
const src = (rel) => fs.readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('Dosen Verifikator dapat membaca naskah yang diverifikasi, tetapi tidak daftar atau formulirnya', () => {
  assert.equal(canAccess(`/dashboard/publikasi/${ID}`, 'DOSEN_VERIFIKATOR'), true);
  assert.equal(canAccess('/dashboard/publikasi', 'DOSEN_VERIFIKATOR'), false);
  assert.equal(canAccess(`/dashboard/publikasi/${ID}/edit`, 'DOSEN_VERIFIKATOR'), false);
  assert.equal(canAccess(`/dashboard/publikasi/${ID}`, 'PENGELOLA_ADUAN'), false);
});

test('GKM dapat mengerjakan tugas review RPS; Kaprodi tidak mengajukan perjalanan', () => {
  assert.equal(canAccess('/dashboard/rps/review-saya', 'GKM'), true);
  assert.equal(canAccess('/dashboard/perjalanan-dinas/baru', 'KAPRODI'), false);
  assert.equal(canAccess('/dashboard/perjalanan-dinas/baru?edit=1', 'KAPRODI'), false);
  assert.equal(canAccess('/dashboard/perjalanan-dinas/baru', 'DOSEN'), true);
  assert.equal(canAccess('/dashboard/perjalanan-dinas/baru', 'ADMIN_PRODI'), true);
});

test('Mitra tidak ada di pemilih peran karena mengisi lewat tautan', () => {
  assert.equal(selectableRoles(CANONICAL_ROLES, 'KAPRODI').includes('MITRA'), false);
});

test('Beranda memuat data sesuai menu peran dan tidak memakai angka karangan', () => {
  const page = src('app/dashboard/page.tsx');
  assert.match(page, /dashboardSources\(currentRole\)/);
  assert.match(page, /dashboardAchievement\(data\)/);
  assert.doesNotMatch(src('components/dashboard/dashboard-summary.tsx'), /aduanTerbuka \* 4/);
  assert.match(src('app/dashboard/kelola/aduan/page.tsx'), /layout\/RoleLink/);
});
