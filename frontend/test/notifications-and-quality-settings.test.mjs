import test from 'node:test';
import assert from 'node:assert/strict';
import { changedSettings, parseQualitySettings } from '../src/lib/quality-settings.ts';
import { applyReads, combineNotifications, rememberRead } from '../src/lib/notifications.ts';
import { parseRole } from '../src/lib/types.ts';

test('Peran alias dikenali saat halaman dimuat, peran tak dikenal tidak', () => {
  for (const role of ['KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK', 'PETUGAS_KEKERASAN', 'HIMPUNAN', 'KAPRODI']) {
    assert.equal(parseRole(role), role);
  }
  assert.equal(parseRole('SUPERADMIN'), undefined);
  assert.equal(parseRole(null), undefined);
});

test('Pengaturan mutu dibaca dari server dan nilai rusak memakai bawaan', () => {
  const s = parseQualitySettings([
    { key: 'trip_report_deadline_days', value: '12' },
    { key: 'cpmk_threshold', value: '500' },
    { key: 'aduan_sla_verifikasi_hari', value: '{"sensitif":2,"non_sensitif":4}' },
  ]);
  assert.equal(s.tripReport, 12);
  assert.equal(s.cpmkTarget, 70);
  assert.deepEqual([s.verifySensitive, s.verifyGeneral], [2, 4]);
  assert.equal(parseQualitySettings(null).surveyExpiry, 30);
});

test('Hanya pengaturan yang berubah yang dikirim', () => {
  const before = parseQualitySettings([]);
  assert.deepEqual(changedSettings(before, before), []);
  assert.deepEqual(changedSettings(before, { ...before, surveyExpiry: 14, verifyGeneral: 5 }), [
    ['survey_invitation_expiry_days', '14'],
    ['aduan_sla_verifikasi_hari', '{"sensitif":1,"non_sensitif":5}'],
  ]);
});

const rawNotif = (id, created_at = '2026-12-25T00:00:00Z', user_id = 'u1') => ({ id, user_id, judul: 'J', pesan: 'P', tipe: 'TINDAKAN', link_terkait: '/x', created_at });
const feed = (notifikasi, tidak_lengkap = false) => ({ status: 'fulfilled', value: { data: { peran_dimiliki: [], notifikasi, tidak_lengkap } } });
const refused = (status, message) => ({ status: 'rejected', reason: { status, message } });

test('Notifikasi memakai isi dan tautan backend, tanda baca diingat per pengguna', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const load = (raw) => combineNotifications([{ role: 'KAPRODI', parts: [feed([raw])] }]).items;
  const raw = rawNotif('trip-approve:1:9');
  const [n] = load(raw);
  assert.deepEqual([n.isi, n.tautan, n.role, n.is_dibaca], ['P', '/x', 'KAPRODI', false]);
  rememberRead([n]);
  assert.equal(load(raw)[0].is_dibaca, true);
  assert.equal(applyReads([n])[0].is_dibaca, true);
  assert.equal(load({ ...raw, user_id: 'u2' })[0].is_dibaca, false);
  assert.equal(load({ ...raw, id: 'trip-approve:1:10' })[0].is_dibaca, false, 'keadaan baru kembali dianggap belum dibaca');
  delete globalThis.localStorage;
});

test('Lonceng menggabungkan semua peran, terbaru dulu, tanpa mengulang yang sama', () => {
  const { items, problem } = combineNotifications([
    { role: 'DOSEN', parts: [feed([rawNotif('a', '2026-12-01T00:00:00Z')]), feed(null)] },
    { role: 'GKM', parts: [feed([rawNotif('a', '2026-12-01T00:00:00Z'), rawNotif('b', '2026-12-05T00:00:00Z')])] },
  ]);
  assert.deepEqual(items.map((n) => [n.id, n.role]), [['b', 'GKM'], ['a', 'DOSEN']]);
  assert.equal(problem, '');
});

test('Kegagalan memuat notifikasi diberitahukan dan yang berhasil tetap tampil', () => {
  const partial = combineNotifications([{ role: 'DOSEN', parts: [feed([rawNotif('a')]), refused(500, 'x')] }]);
  assert.equal(partial.items.length, 1);
  assert.equal(partial.failed, false);
  assert.match(partial.problem, /Sebagian notifikasi/);
  assert.match(combineNotifications([{ role: 'DOSEN', parts: [feed([], true)] }]).problem, /Sebagian notifikasi/);
  const none = combineNotifications([{ role: 'DOSEN', parts: [refused(0, 'x'), refused(0, 'x')] }]);
  assert.equal(none.failed, true);
  assert.match(none.problem, /belum dapat dimuat/);
  assert.equal(combineNotifications([{ role: 'MAHASISWA', parts: [feed([]), refused(403, 'Hubungi Admin Prodi.')] }]).problem, 'Hubungi Admin Prodi.');
});

test('Lonceng menyegarkan diri sendiri dan berpindah peran sebelum membuka halaman', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
  const [hook, bell, client] = await Promise.all([read('lib/hooks/useNotifications.ts'), read('components/layout/NotificationBell.tsx'), read('lib/api/client.ts')]);
  for (const part of [/setInterval/, /visibilitychange/, /DATA_CHANGED_EVENT/, /clearInterval/]) assert.match(hook, part);
  assert.match(client, /if \(response\.ok\) announceChange\(options\.method, normalizedEndpoint\)/);
  assert.ok(bell.indexOf('switchOwnRole(n.role)') < bell.indexOf('router.push(n.tautan)'));
  assert.match(bell, /Tandai semua dibaca/);
});
