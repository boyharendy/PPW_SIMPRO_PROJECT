import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Data contoh fitur mutu & tata kelola di frontend kosong: fallback tidak lagi menampilkan data palsu', () => {
  const mock = read('src/lib/mock-data.ts');
  for (const name of [
    'mockPartners', 'mockPlacements', 'mockSurveyTemplates', 'mockSurveyInvitations', 'mockSurveyResponses',
    'mockPublications', 'mockBusinessTrips', 'mockRkaDocuments', 'mockRkaRealizations',
    'mockRpsSubmissions', 'mockCourseEvaluations', 'mockComplaints',
  ]) {
    assert.match(mock, new RegExp(`export const ${name}(\\s*:[^=]+)?=\\s*\\[\\];`), name);
  }
  assert.doesNotMatch(read('src/lib/api/services/rps.service.ts'), /mockRpsSubmissions/);
  assert.doesNotMatch(read('src/app/(public)/mitra/isi/[token]/page.tsx'), /mock-data/);
});

test('Cache localStorage lama berisi data contoh dibuang sekali per browser', () => {
  const sync = read('src/lib/storage-sync.ts');
  assert.match(sync, /purgeDemoCacheOnce\(\)/);
  assert.match(sync, /CACHE_VERSION_KEY/);
});

test('Backend mode lokal dan migrasi seed tidak mengisi transaksi fitur mutu & tata kelola', () => {
  const seed = read('../backend/cmd/api/persona_roles.go');
  assert.doesNotMatch(seed, /CreateSurvey|CreateInvitation|pubs\.Create|complaints\.Create|rps\.Create/);
  for (const repo of ['trip', 'rka', 'rps', 'evaluation']) {
    assert.doesNotMatch(read(`../backend/internal/repository/${repo}_repository.go`), /seedInitialData/, repo);
  }
  const sql = read('../supabase/migrations/20261215033157_seed_personas_and_academic_reference.sql');
  assert.doesNotMatch(sql, /INSERT INTO (partner_institutions|partner_surveys|publications|rka_documents|rps_submissions|course_feedback_summaries)/);
});
