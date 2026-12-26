import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Modul ini memakai alias "@/" dari tsconfig, yang tidak dikenal Node.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier.startsWith('@/')
      ? next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
      : next(specifier, context),
});
const { accountCanOpen, accountNavItems, roleForPath } = await import('../src/lib/role-access.ts');

const kaprodi = { roles: ['KAPRODI', 'DOSEN'], activeRole: 'KAPRODI' };
const hrefs = (user) => accountNavItems(user).map((item) => item.href);

test('Menu samping memuat menu semua peran akun, apa pun peran yang sedang dipakai', () => {
  const menu = hrefs(kaprodi);
  assert.ok(menu.includes('/dashboard/perjalanan-dinas/persetujuan'), 'menu Kaprodi');
  assert.ok(menu.includes('/dashboard/publikasi/review-saya'), 'menu Dosen');
  assert.deepEqual(hrefs({ ...kaprodi, activeRole: 'DOSEN' }), menu);
  assert.equal(new Set(menu).size, menu.length, 'tidak ada menu ganda');
});

test('Akun satu peran tidak mendapat menu tambahan', () => {
  const student = { roles: ['MAHASISWA'], activeRole: 'MAHASISWA' };
  assert.equal(accountCanOpen('/dashboard/rka', student), false);
  assert.equal(roleForPath('/dashboard/rka', student), null);
});

test('Peran untuk tiap halaman dipilih otomatis, apa pun peran terakhir yang dipakai', () => {
  for (const activeRole of kaprodi.roles) {
    const pick = (path) => roleForPath(path, { ...kaprodi, activeRole });
    assert.equal(pick('/dashboard/perjalanan-dinas'), 'KAPRODI');
    assert.equal(pick('/dashboard/rps'), 'KAPRODI');
    assert.equal(pick('/dashboard/perjalanan-dinas/baru'), 'DOSEN');
    assert.equal(pick('/dashboard/rps/ajukan'), 'DOSEN');
    assert.equal(pick('/dashboard/publikasi/baru'), 'DOSEN');
    assert.equal(pick('/dashboard/publikasi/review-saya'), 'DOSEN');
    assert.equal(pick('/dashboard'), activeRole);
    assert.equal(pick('/dashboard/profil'), activeRole);
  }
});

test('Halaman kerja memakai pelaksananya, halaman pantau memakai cakupan terluas', () => {
  const pick = (path, ...roles) => roleForPath(path, { roles, activeRole: roles[0] });
  assert.equal(pick('/dashboard/kepuasan-mitra', 'KOORDINATOR_KP', 'KAPRODI'), 'KAPRODI');
  assert.equal(pick('/dashboard/kepuasan-mitra/instrumen', 'KAPRODI', 'KOORDINATOR_KP'), 'KOORDINATOR_KP');
  assert.equal(pick('/dashboard/kelola/aduan', 'KAPRODI', 'PENGELOLA_ADUAN'), 'PENGELOLA_ADUAN');
  assert.equal(pick('/dashboard/perwalian', 'KAPRODI', 'DOSEN_WALI'), 'DOSEN_WALI');
  assert.equal(pick('/dashboard/pelanggaran/verifikasi', 'DOSEN', 'DOSEN_WALI'), 'DOSEN_WALI');
  assert.equal(pick('/dashboard/publikasi/verifikasi', 'DOSEN_VERIFIKATOR', 'DOSEN'), 'DOSEN');
});

test('Kanal sensitif tetap tertutup bagi pengelola aduan tanpa mandat', () => {
  const item = '/dashboard/kelola/aduan/sensitif';
  assert.equal(hrefs({ roles: ['DOSEN', 'PENGELOLA_ADUAN'], activeRole: 'DOSEN' }).includes(item), false);
  assert.equal(hrefs({ roles: ['PENGELOLA_ADUAN'], activeRole: 'PENGELOLA_ADUAN', penanganan_kekerasan: true }).includes(item), true);
});
