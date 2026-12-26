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
const { achievementRows, combineOverview, headlineCards, mergeTasks, metricText, otherMetrics } = await import(
  '../src/components/dashboard/dashboard-summary.ts'
);
const { mainRole, otherRoles } = await import('../src/lib/held-roles.ts');

const task = (id, tautan, sejak = '2026-12-01T00:00:00Z', tipe = 'TINDAKAN') => ({ id, judul: id, pesan: '', tipe, tautan, sejak });
const metric = (kunci, nilai, extra = {}) => ({ kunci, label: kunci, nilai, keterangan: '', tautan: '/dashboard/rps', utama: false, ...extra });
const role = (name, tasks = [], metrics = []) => ({ role: name, tasks, metrics });
const ok = (data) => ({ status: 'fulfilled', value: { data: { tugas: [], ringkasan: [], tidak_lengkap: false, ...data } } });

test('Peran khusus tidak diulang bila peran gabungannya juga dipegang', () => {
  assert.deepEqual(otherRoles(['DOSEN', 'KOORDINATOR_KP_PSI_PDLK', 'KOORDINATOR_KP', 'KOORDINATOR_PSI'], 'DOSEN'), ['KOORDINATOR_KP_PSI_PDLK']);
  assert.deepEqual(otherRoles(['DOSEN', 'KOORDINATOR_KP'], 'DOSEN'), ['KOORDINATOR_KP']);
});

test('Isi beranda mengikuti peran utama, bukan peran halaman terakhir', () => {
  assert.equal(mainRole(['DOSEN', 'KAPRODI'], 'DOSEN'), 'KAPRODI');
  assert.equal(mainRole(['MAHASISWA', 'KETUA_KELAS'], 'KETUA_KELAS'), 'KETUA_KELAS');
  assert.equal(mainRole(['KOORDINATOR_KP'], 'KOORDINATOR_KP'), 'KOORDINATOR_KP');
});

test('Tugas semua peran digabung tanpa ganda, peran aktif didahulukan', () => {
  const same = task('complaint-task:1', '/dashboard/kelola/aduan/tugas-saya');
  const merged = mergeTasks([role('KAPRODI', [same]), role('DOSEN', [same, task('rps', '/dashboard/rps')])]);
  assert.deepEqual(merged.map((t) => [t.id, t.role]), [['complaint-task:1', 'KAPRODI'], ['rps', 'DOSEN']]);
});

test('Tugas yang lewat tenggat di atas, lalu yang paling lama menunggu', () => {
  const merged = mergeTasks([role('DOSEN', [
    task('baru', '/dashboard/rps', '2026-12-20T00:00:00Z'),
    task('lama', '/dashboard/rps', '2026-12-01T00:00:00Z'),
    task('telat', '/dashboard/rps', '2026-12-25T00:00:00Z', 'PERINGATAN'),
  ])]);
  assert.deepEqual(merged.map((t) => t.id), ['telat', 'lama', 'baru']);
});

test('Tugas yang halamannya tidak boleh dibuka peran itu tidak ditampilkan', () => {
  assert.equal(mergeTasks([role('ADMIN_PRODI', [task('x', '/dashboard/pelanggaran')])]).length, 0);
});

test('Kartu besar paling banyak empat dan sisanya masuk ringkasan lainnya', () => {
  const main = [1, 2, 3, 4, 5].map((n) => metric(`m${n}`, n, { utama: true }));
  const kaprodi = role('KAPRODI', [], [...main, metric('lain', 9)]);
  const dosen = role('DOSEN', [], [metric('m1', 1), metric('m1', 7)]);
  assert.equal(headlineCards(kaprodi).length, 4);
  assert.deepEqual(otherMetrics([kaprodi, dosen]).map((m) => [m.id, m.nilai]), [['KAPRODI:m5', 5], ['KAPRODI:lain', 9], ['DOSEN:m1', 7]]);
  assert.equal(otherMetrics([dosen, role('KOORDINATOR_KP', [], [metric('skor', 4)])]).at(-1).label, 'skor (KP)');
});

test('Data kosong tampil "-" dan capaian tidak dirata-ratakan', () => {
  assert.equal(metricText(metric('a', null)), '-');
  assert.equal(metricText(metric('a', 12.5, { satuan: 'PERSEN' })), '12,5%');
  const rows = achievementRows(role('KAPRODI', [], [metric('a', 1, { capaian: 20, label_capaian: 'A' }), metric('b', 1), metric('c', 1, { capaian: 0 })]));
  assert.deepEqual(rows, [{ label: 'A', pct: 20 }, { label: 'c', pct: 0 }]);
});

test('Bagian yang gagal dimuat diberitahukan tanpa menghapus bagian lain', () => {
  const half = combineOverview('KAPRODI', [ok({ ringkasan: [metric('a', 1)] }), { status: 'rejected', reason: new Error('putus') }]);
  assert.equal(half.metrics.length, 1);
  assert.match(half.problem, /belum dapat dimuat/);
  const refused = Object.assign(new Error('Akun belum terhubung dengan NIM'), { status: 403 });
  assert.equal(combineOverview('MAHASISWA', [ok({}), { status: 'rejected', reason: refused }]).problem, 'Akun belum terhubung dengan NIM');
  assert.equal(combineOverview('GKM', [ok({}), ok({})]).problem, undefined);
});
