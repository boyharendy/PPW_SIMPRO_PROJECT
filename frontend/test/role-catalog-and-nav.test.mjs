import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV_ITEMS, isNavItemVisible } from '../src/lib/navigation.ts';
import { canManageRole, ROLE_CATALOG } from '../src/lib/role-catalog.ts';
import fs from 'node:fs';

const item = (href) => NAV_ITEMS.find((n) => n.href === href);

test('Peran: Admin Prodi mengatur semua peran operasional, bukan mandat Kaprodi atau jabatan struktural', () => {
  const operational = ROLE_CATALOG.flatMap((g) => g.roles).filter((r) => r.authority === 'OPERASIONAL');
  assert.ok(operational.length >= 10);
  for (const r of operational) {
    assert.equal(canManageRole('ADMIN_PRODI', r.role), true, r.role);
    assert.equal(canManageRole('KAPRODI', r.role), true, r.role);
  }
  for (const role of ['PENGELOLA_ADUAN', 'DOSEN_VERIFIKATOR']) {
    assert.equal(canManageRole('ADMIN_PRODI', role), false, role);
    assert.equal(canManageRole('KAPRODI', role), true, role);
  }
  for (const role of ['KAPRODI', 'ADMIN_PRODI', 'HIMPUNAN']) {
    assert.equal(canManageRole('ADMIN_PRODI', role), false, role);
    assert.equal(canManageRole('KAPRODI', role), false, role);
  }
  assert.equal(canManageRole('DOSEN', 'MAHASISWA'), false);
});

test('Menu Aduan Sensitif hanya untuk Pengelola Aduan ber-mandat PGL-K', () => {
  const sensitif = item('/dashboard/kelola/aduan/sensitif');
  assert.equal(isNavItemVisible(sensitif, { activeRole: 'PENGELOLA_ADUAN', penanganan_kekerasan: true }), true);
  assert.equal(isNavItemVisible(sensitif, { activeRole: 'PENGELOLA_ADUAN', penanganan_kekerasan: false }), false);
  assert.equal(isNavItemVisible(sensitif, { activeRole: 'KAPRODI', penanganan_kekerasan: true }), false);
  // Menu antrean umum tetap terlihat bagi Pengelola Aduan tanpa PGL-K
  assert.equal(isNavItemVisible(item('/dashboard/kelola/aduan'), { activeRole: 'PENGELOLA_ADUAN' }), true);
});

test('GKM sebagai penanggung jawab disposisi melihat menu Disposisi Tugas Saya', () => {
  assert.equal(isNavItemVisible(item('/dashboard/kelola/aduan/tugas-saya'), { activeRole: 'GKM' }), true);
  assert.equal(isNavItemVisible(item('/dashboard/kelola/aduan/tugas-saya'), { activeRole: 'MAHASISWA' }), false);
});

test('Jejak Audit membaca peran ditambah/dicabut dan hanya menyebut PGL-K bila mandatnya berubah', () => {
  const src = fs.readFileSync(new URL('../src/components/pengaturan/AuditLogSection.tsx', import.meta.url), 'utf8');
  assert.match(src, /data_baru\?\.ditambah/);
  assert.match(src, /data_baru\?\.dicabut/);
  assert.match(src, /pglkBefore !== pglkAfter/);
  assert.doesNotMatch(src, />Mandat PGL-K diperbarui</);
});

const src = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('Dosen punya rekap miliknya sendiri untuk Publikasi, Perjalanan Dinas, dan RPS', () => {
  for (const href of ['/dashboard/publikasi/rekap', '/dashboard/perjalanan-dinas/rekap', '/dashboard/rps/rekap']) {
    assert.ok(item(href).roles.includes('DOSEN'), href);
  }
  const pub = src('app/dashboard/publikasi/rekap/page.tsx');
  const trip = src('app/dashboard/perjalanan-dinas/rekap/page.tsx');
  const rps = src('app/dashboard/rps/rekap/page.tsx');
  assert.match(pub, /isOwnScope = user\.activeRole !== 'KAPRODI'/);
  assert.match(trip, /isTripOwnedByUser\(t, user\.id\)/);
  assert.match(rps, /s\.dosen_pengampu_id === user\.id/);
  // Ekspor rekap prodi tidak ditawarkan pada lingkup milik sendiri (endpoint /recap ditolak untuk Dosen).
  for (const code of [pub, trip, rps]) assert.match(code, /isOwnScope \? \(\s*<ExportMenu serverRender filename=/);
});

test('log audit hanya untuk Kaprodi; dasbor menunggu sesi peran sebelum dirender', () => {
  const peran = src('app/dashboard/pengaturan/peran/page.tsx');
  assert.match(peran, /\{isKaprodi && <AuditLogSection/);
  assert.match(peran, /isKaprodi \? adminService\.getAuditLogs/);
  const ctx = src('lib/context.tsx');
  assert.match(ctx, /useState<boolean>\(true\)/);
  const dash = src('app/dashboard/page.tsx');
  assert.doesNotMatch(dash, /mockPublications|\|\| 88|\|\| 82/);
  assert.match(src('components/dashboard/dashboard-role-config.ts'), /kepuasanMitraAvg: 0,/);
});

test('rekap lingkup sendiri tetap diekspor sebagai .xlsx/.pdf asli lewat /exports/render', () => {
  const menu = src('components/ui/ExportMenu.tsx');
  assert.match(menu, /\/exports\/render/);
  assert.match(menu, /realFiles \? 'Excel \(\.xlsx\)'/);
  assert.match(src('app/dashboard/rka/[tahun]/realisasi/page.tsx'), /<ExportMenu serverRender/);
  // Halaman modul 1–6 (sertifikat) tidak ikut berubah perilakunya.
  assert.doesNotMatch(src('app/dashboard/sertifikat/rekap/page.tsx'), /serverRender/);
});
