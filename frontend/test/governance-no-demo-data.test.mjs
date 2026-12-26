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

test('Fitur mutu & tata kelola tidak menulis orang, ID, atau mitra contoh di kode', () => {
  for (const file of [
    'src/lib/trip-utils.ts', 'src/lib/publication-verifiers.ts', 'src/lib/api/services/rps.service.ts',
    'src/app/dashboard/pengaturan/peran/page.tsx', 'src/app/(public)/mitra/isi/[token]/page.tsx',
    'src/app/dashboard/kepuasan-mitra/page.tsx', 'src/app/dashboard/kepuasan-mitra/pengiriman/page.tsx',
  ]) {
    assert.doesNotMatch(read(file), /a0000000-0000-|mock-data|DUMMY_|\|\| '(PT )?Mitra (Industri|Perusahaan)'/, file);
  }
  assert.doesNotMatch(read('../backend/internal/repository/survey_repository.go'), /mockPlacements/);
  assert.doesNotMatch(read('../backend/internal/repository/reference_repository.go'), /PT Telekomunikasi|PT Bank Mandiri/);
});

test('Angka pada menu samping dihitung dari notifikasi server, bukan dari data di peramban', async () => {
  assert.doesNotMatch(read('src/components/layout/Sidebar.tsx'), /mock-data|storage-sync|localStorage/);
  const { countByMenu } = await import('../src/lib/notifications.ts');
  assert.deepEqual(
    countByMenu([{ id: 'trip-approve:a:1' }, { id: 'trip-approve:b:2' }, { id: 'complaint-sensitive:c:3' }, { id: 'pub-verified:d:4' }]),
    { '/dashboard/perjalanan-dinas/persetujuan': 2, '/dashboard/kelola/aduan/sensitif': 1 },
  );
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
