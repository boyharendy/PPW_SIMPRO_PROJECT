import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canAccess } from '../src/lib/navigation.ts';
import { isEmailCode, passwordProblem } from '../src/lib/password-rules.ts';
import { nameInitials } from '../src/lib/initials.ts';
import { CANONICAL_ROLES } from '../src/lib/types.ts';

const src = (rel) => fs.readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('Profil sendiri terbuka untuk semua peran, tetapi halaman tak dikenal tetap ditolak', () => {
  for (const role of CANONICAL_ROLES) assert.equal(canAccess('/dashboard/profil', role), true, role);
  assert.equal(canAccess('/dashboard/profil/lain', 'KAPRODI'), false);
});

test('Inisial avatar tidak memakai gelar', () => {
  assert.equal(nameInitials('Ir. Hendra Wijaya, M.Sc.'), 'HW');
  assert.equal(nameInitials('Dr. Eng. Siti Nurhaliza, M.Kom.'), 'SN');
  assert.equal(nameInitials('Budi'), 'B');
  assert.equal(nameInitials(''), 'P');
});

test('Menu akun memuat profil dan keluar, tanpa ganti peran', () => {
  assert.match(src('components/layout/Header.tsx'), /<AccountMenu \/>/);
  const menu = src('components/layout/AccountMenu.tsx');
  assert.match(menu, /href=\{PROFILE_HREF\}/);
  assert.doesNotMatch(menu + src('components/layout/Sidebar.tsx'), /Ganti peran|switchOwnRole|setActiveRole|ROLE_LABELS|roleSummary/);
  assert.match(menu, /<SignOutDialog/);
});

test('Setelah keluar, dasbor tertutup sampai pengguna masuk lagi', () => {
  const context = src('lib/context.tsx');
  const logout = context.slice(context.indexOf('const logout ='), context.indexOf('const dismissSessionMessage ='));
  assert.ok(logout.indexOf('setSignedOut(true)') < logout.indexOf('authService.logout()'), 'tanda keluar dipasang sebelum sesi ditutup');
  assert.match(src('app/dashboard/layout.tsx'), /<RequireSession>/);
  assert.match(src('components/layout/RequireSession.tsx'), /replace\('\/login'\)/);
});

test('Ganti kata sandi memeriksa isian sebelum dikirim', () => {
  const check = (current, next, confirm = next) => passwordProblem({ current, next, confirm });
  assert.match(check('', 'sandi-baru-1'), /ketiga kolom/);
  assert.match(check('lama', 'pendek'), /8 sampai 72/);
  assert.match(check('lama', 'a'.repeat(73)), /8 sampai 72/);
  assert.match(check('sandi-sama-1', 'sandi-sama-1'), /berbeda/);
  assert.match(check('lama', 'sandi-baru-1', 'sandi-baru-2'), /tidak sama/);
  assert.equal(check('lama', 'sandi-baru-1'), null);
});

test('Login memakai username, dan username hanya ditampilkan di profil', () => {
  const login = src('app/(public)/login/page.tsx');
  assert.match(login, /htmlFor="login-username">Username</);
  assert.doesNotMatch(login, /type="email"|akun contoh/);
  assert.match(src('lib/account-profile.ts'), /Username \(tetap\)/);
});

test('Penggantian kata sandi berhenti di langkah kode bila server memintanya', () => {
  const form = src('components/profil/ChangePasswordForm.tsx');
  assert.ok(form.indexOf('data?.perlu_kode') < form.indexOf("setNotice('Kata sandi berhasil diganti.')"));
  assert.deepEqual(['123456', '12345', '12345a', ''].map(isEmailCode), [true, false, false, false]);
});
