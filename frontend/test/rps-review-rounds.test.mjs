import test from 'node:test';
import assert from 'node:assert/strict';
import { awaitsRpsReviewFrom, currentRpsReviews } from '../src/lib/rps-utils.ts';

const day = (n) => `2026-11-${String(n).padStart(2, '0')}T08:00:00Z`;
const version = (n) => ({ id: `v${n}`, created_at: day(n) });
const review = (id, assigned, rekomendasi, status = rekomendasi ? 'SELESAI' : 'DITUGASKAN') => ({
  id, reviewer_id: id, ditugaskan_at: day(assigned), rekomendasi, status, items: [],
});
const ids = (status, versions, reviews) => currentRpsReviews({ status, versions, reviews }).map((r) => r.id);

test('Semua reviewer pada putaran berjalan ditampilkan, termasuk yang belum selesai', () => {
  assert.deepEqual(ids('DIREVIEW', [version(1)], [review('a', 2, 'DISETUJUI'), review('b', 2)]), ['a', 'b']);
  assert.deepEqual(ids('DISETUJUI', [version(1)], [review('a', 2, 'DISETUJUI'), review('b', 2, 'DISETUJUI')]), ['a', 'b']);
});

test('Permintaan revisi tetap terbaca dosen walau reviewer lain setuju atau dibatalkan', () => {
  const reviews = [review('a', 2, 'PERLU_REVISI'), review('b', 2, 'DISETUJUI'), review('c', 2, undefined, 'DIBATALKAN')];
  assert.deepEqual(ids('PERLU_REVISI', [version(1)], reviews), ['a', 'b']);
  assert.deepEqual(ids('PERLU_REVISI', [version(1)], [review('a', 2, 'PERLU_REVISI'), review('lama', 2)]), ['a']);
});

test('Review putaran sebelumnya tidak tercampur setelah versi baru diunggah', () => {
  const first = [review('a', 2, 'PERLU_REVISI'), review('b', 2, 'DISETUJUI')];
  assert.deepEqual(ids('DIREVIEW', [version(1), version(3)], [...first, review('d', 4)]), ['d']);
});

test('Tautan tanpa versi baru tetap memisahkan putaran lewat permintaan revisi', () => {
  const reviews = [review('a', 2, 'PERLU_REVISI'), review('d', 4, 'DISETUJUI')];
  assert.deepEqual(ids('DISETUJUI', [version(1)], reviews), ['d']);
  assert.deepEqual(ids('PERLU_REVISI', [version(1)], [review('a', 2, 'PERLU_REVISI'), review('d', 4, 'PERLU_REVISI')]), ['d']);
});

test('Tugas review hanya aktif bagi reviewer yang belum selesai', () => {
  const sub = { status: 'DIREVIEW', reviews: [review('a', 2, 'DISETUJUI'), review('b', 2)] };
  assert.equal(awaitsRpsReviewFrom(sub, 'a'), false);
  assert.equal(awaitsRpsReviewFrom(sub, 'b'), true);
  assert.equal(awaitsRpsReviewFrom({ ...sub, status: 'PERLU_REVISI' }, 'b'), false);
});
