import test from 'node:test';
import assert from 'node:assert/strict';
import { changedSettings, parseQualitySettings } from '../src/lib/quality-settings.ts';
import { rememberRead, toNotifications } from '../src/lib/notifications.ts';
import { parseRole, selectableRoles } from '../src/lib/types.ts';

test('Peran alias dikenali saat halaman dimuat, peran tak dikenal tidak', () => {
  for (const role of ['KOORDINATOR_KP', 'KOORDINATOR_PSI', 'KOORDINATOR_PDLK', 'PETUGAS_KEKERASAN', 'HIMPUNAN', 'KAPRODI']) {
    assert.equal(parseRole(role), role);
  }
  assert.equal(parseRole('SUPERADMIN'), undefined);
  assert.equal(parseRole(null), undefined);
});

test('Pemilih peran memuat peran alias yang sedang aktif', () => {
  assert.deepEqual(selectableRoles(['KAPRODI', 'GKM'], 'KOORDINATOR_KP'), ['KAPRODI', 'GKM', 'KOORDINATOR_KP']);
  assert.deepEqual(selectableRoles(['KAPRODI', 'GKM'], 'GKM'), ['KAPRODI', 'GKM']);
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

test('Notifikasi memakai isi dan tautan backend, tanda baca diingat per pengguna', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const raw = { id: 'trip-approve:1:9', user_id: 'u1', judul: 'J', pesan: 'P', tipe: 'TINDAKAN', link_terkait: '/x', created_at: '2026-12-25T00:00:00Z' };
  const [n] = toNotifications([raw]);
  assert.equal(n.isi, 'P');
  assert.equal(n.tautan, '/x');
  assert.equal(n.is_dibaca, false);
  rememberRead(n);
  assert.equal(toNotifications([raw])[0].is_dibaca, true);
  assert.equal(toNotifications([{ ...raw, user_id: 'u2' }])[0].is_dibaca, false);
  delete globalThis.localStorage;
});
