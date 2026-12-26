import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV_ITEMS, isNavItemVisible } from '../src/lib/navigation.ts';
import {
  addedRoleLabels, canManageRole, coordinatorPrograms, fitsAccountType, kaprodiCandidates, kaprodiHolders, ROLE_CATALOG, roleSummary, withCoordinatorPrograms,
} from '../src/lib/role-catalog.ts';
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
  assert.match(pub, /isOwnScope \? \(\s*<ExportMenu serverRender filename=/);
  assert.match(trip, /<ExportMenu serverRender filename=/);
  // Rekap RPS selalu mengekspor tabel yang tampil, sesuai semester yang dipilih, untuk semua peran.
  assert.match(rps, /<ExportMenu serverRender filename=/);
  assert.doesNotMatch(rps, /exportEndpoint/);
});

test('log audit hanya untuk Kaprodi; dasbor menunggu sesi peran sebelum dirender', () => {
  const peran = src('app/dashboard/pengaturan/peran/page.tsx');
  assert.match(peran, /\{isKaprodi && <AuditLogSection/);
  assert.match(peran, /isKaprodi \? adminService\.getAuditLogs/);
  const ctx = src('lib/context.tsx');
  assert.match(ctx, /useState<boolean>\(true\)/);
  const dash = src('app/dashboard/page.tsx');
  assert.doesNotMatch(dash, /mockPublications|\|\| 88|\|\| 82/);
});

test('rekap lingkup sendiri tetap diekspor sebagai .xlsx/.pdf asli lewat /exports/render', () => {
  const menu = src('components/ui/ExportMenu.tsx');
  assert.match(menu, /\/exports\/render/);
  assert.match(menu, /realFiles \? 'Excel \(\.xlsx\)'/);
  assert.match(src('app/dashboard/rka/[tahun]/realisasi/page.tsx'), /<ExportMenu serverRender/);
  // Halaman modul 1–6 (sertifikat) tidak ikut berubah perilakunya.
  assert.doesNotMatch(src('app/dashboard/sertifikat/rekap/page.tsx'), /serverRender/);
});

test('Atur Peran: pilihan mengikuti jenis akun, sama dengan aturan backend', () => {
  const offered = (type) => ROLE_CATALOG.flatMap((g) => g.roles).map((r) => r.role).filter((r) => fitsAccountType(type, r));
  assert.deepEqual(offered('MAHASISWA'), ['MAHASISWA', 'KETUA_KELAS', 'PENGURUS_HIMPUNAN']);
  assert.deepEqual(offered('TENDIK'), ['PENGELOLA_ADUAN']);
  assert.equal(offered('DOSEN').includes('KETUA_KELAS'), false);
  assert.equal(offered('').length, ROLE_CATALOG.flatMap((g) => g.roles).length);

  const go = fs.readFileSync(new URL('../../backend/internal/usecase/admin_account_roles.go', import.meta.url), 'utf8');
  for (const [type, key] of [['MAHASISWA', 'accountStudent'], ['DOSEN', 'accountLecturer'], ['TENDIK', 'accountStaff']]) {
    const block = go.match(new RegExp(`${key}:\\s*\\{([^}]*)\\}`))[1];
    assert.deepEqual([...block.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).sort(), offered(type).sort(), type);
  }
});

test('Koordinator tampil sebagai satu peran dan disimpan per program', () => {
  const all = ['DOSEN', 'KOORDINATOR_KP', 'KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_PDLK', 'KOORDINATOR_PSI'];
  assert.deepEqual(roleSummary(all).map((r) => r.label), ['Dosen', 'Koordinator KP, PSI, PDLK']);

  const narrowed = withCoordinatorPrograms(all, ['PSI', 'KP'], all);
  assert.deepEqual(narrowed, ['DOSEN', 'KOORDINATOR_KP', 'KOORDINATOR_PSI']);
  assert.deepEqual(addedRoleLabels(narrowed, all), ['Koordinator PDLK']);
  assert.deepEqual(withCoordinatorPrograms(narrowed, ['KP', 'PSI', 'PDLK'], all).sort(), [...all].sort());
  assert.deepEqual(withCoordinatorPrograms(['DOSEN'], ['KP', 'PSI', 'PDLK'], ['DOSEN']), ['DOSEN', 'KOORDINATOR_KP_PSI_PDLK']);
  assert.deepEqual(coordinatorPrograms(withCoordinatorPrograms(all, [], all)), []);
});

test('Ganti Kaprodi: hanya dosen aktif yang dapat dipilih dan kartunya hanya untuk Admin Prodi', () => {
  const akun = (id, tipe_pengguna, roles, is_active = true) => ({ id, nama_lengkap: id, tipe_pengguna, roles, is_active });
  const accounts = [
    akun('Siti', 'DOSEN', ['DOSEN', 'GKM']), akun('Ahmad', 'DOSEN', ['DOSEN', 'KAPRODI']), akun('Hendra', 'DOSEN', ['DOSEN']),
    akun('Budi', 'TENDIK', ['ADMIN_PRODI']), akun('Rian', 'MAHASISWA', ['MAHASISWA']), akun('Joko', 'DOSEN', ['DOSEN'], false),
    akun('Contoh', undefined, ['DOSEN']),
  ];
  assert.deepEqual(kaprodiCandidates(accounts).map((a) => a.id), ['Hendra', 'Siti']);
  assert.deepEqual(kaprodiHolders(accounts).map((a) => a.id), ['Ahmad']);
  assert.match(src('app/dashboard/pengaturan/peran/page.tsx'), /\{isAdminProdi && !accountsError && \(\s*<KaprodiHandoverSection/);
});
