import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const recapPagePath = path.resolve(__dirname, '../src/app/dashboard/publikasi/rekap/page.tsx');

test('buildPublicationDistribution computes sorted table rows with counts, percentages, and student collaboration without mutating input', async () => {
  const mod = await import('../src/lib/publication-recap.ts');
  const {
    buildPublicationDistribution,
    buildPublicationYearRows,
    PUBLICATION_RECAP_VIEW_OPTIONS,
  } = mod;

  assert.deepEqual(
    PUBLICATION_RECAP_VIEW_OPTIONS.map((o) => o.value),
    ['TAHUN', 'STATUS', 'JENIS', 'PERINGKAT']
  );

  const sample = Object.freeze([
    Object.freeze({ tahun: 2025, jenis: 'PROSIDING', peringkat: 'NON_PERINGKAT', status: 'DIAJUKAN', tipe_pencatat: 'MAHASISWA' }),
    Object.freeze({ tahun: 2025, jenis: 'PROSIDING', peringkat: 'NON_PERINGKAT', status: 'DALAM_REVIEW', tipe_pencatat: 'DOSEN' }),
    Object.freeze({ tahun: 2024, jenis: 'PROSIDING', peringkat: 'SINTA_3', status: 'REVISI', tipe_pencatat: 'DOSEN' }),
    Object.freeze({ tahun: 2025, jenis: 'JURNAL', peringkat: 'SCOPUS_Q2', status: 'TERBIT', tipe_pencatat: 'DOSEN', authors: [{ tipe_penulis: 'MAHASISWA' }] }),
    Object.freeze({ tahun: 2024, jenis: 'HKI', peringkat: 'NON_PERINGKAT', status: 'TERBIT', tipe_pencatat: 'DOSEN' }),
  ]);

  const byStatus = buildPublicationDistribution(sample, 'STATUS');
  assert.equal(byStatus[0].label, 'Dalam Review / Diajukan');
  assert.equal(byStatus[0].count, 3);
  assert.equal(byStatus[0].pct, 60);
  assert.equal(byStatus[0].melibatkanMhs, 1);
  assert.equal(byStatus[1].label, 'Terbit');
  assert.equal(byStatus[1].count, 2);
  assert.equal(byStatus[1].pct, 40);
  assert.equal(byStatus[1].melibatkanMhs, 1);

  const byJenis = buildPublicationDistribution(sample, 'JENIS');
  assert.equal(byJenis[0].label, 'Prosiding Konferensi');
  assert.equal(byJenis[0].count, 3);
  assert.equal(byJenis[0].pct, 60);
  assert.equal(byJenis[1].label, 'Jurnal Ilmiah');
  assert.equal(byJenis[1].count, 1);
  assert.equal(byJenis[1].terbit, 1);

  const byPeringkat = buildPublicationDistribution(sample, 'PERINGKAT');
  assert.equal(byPeringkat[0].label, 'Non-Peringkat / Prosiding / HKI');
  assert.equal(byPeringkat[0].count, 3);
  assert.equal(byPeringkat[0].pct, 60);

  // Year rows respect selectedYear filter
  const allYears = buildPublicationYearRows(sample, [2025, 2024], 'ALL');
  assert.equal(allYears.length, 2);
  assert.equal(allYears[0].tahun, 2025);
  assert.equal(allYears[0].total, 3);
  assert.equal(allYears[0].melibatkanMhs, 2);

  const only2025 = buildPublicationYearRows(sample, [2025, 2024], '2025');
  assert.equal(only2025.length, 1);
  assert.equal(only2025[0].tahun, 2025);

  // Edge case: empty dataset
  const emptyStatus = buildPublicationDistribution([], 'STATUS');
  assert.equal(emptyStatus.length, 4);
  assert.ok(emptyStatus.every((item) => item.count === 0 && item.pct === 0 && item.melibatkanMhs === 0));
});

test('Rekap publikasi page removes separate progress-bar card and integrates dropdown filter into the single recap table', () => {
  const code = fs.readFileSync(recapPagePath, 'utf8');

  assert.doesNotMatch(
    code,
    /grid-cols-1\s+lg:grid-cols-3/,
    'Rekap publikasi must not render 3 side-by-side distribution cards'
  );
  assert.doesNotMatch(
    code,
    /h-2 bg-slate-100 rounded-full/,
    'Rekap publikasi must not render a separate progress-bar distribution card above the table'
  );
  assert.match(
    code,
    /aria-label="Filter Tampilan Rekap Publikasi"/,
    'Rekap publikasi table header must contain the view/filter dropdown'
  );
  assert.match(
    code,
    /PUBLICATION_RECAP_VIEW_OPTIONS/,
    'Rekap publikasi must render dropdown options from PUBLICATION_RECAP_VIEW_OPTIONS'
  );
  assert.match(
    code,
    /DataTable/,
    'Rekap publikasi must display the selected view inside the recap table'
  );
});

test('Rekap publikasi only lists years found in the data and reports load failures', () => {
  const code = fs.readFileSync(recapPagePath, 'utf8');

  assert.doesNotMatch(code, /\[\s*20\d{2}\s*,/, 'Rekap publikasi must not fall back to hard-coded years');
  assert.match(code, /<LoadErrorNotice/, 'Rekap publikasi must not show a failed load as an empty recap');
});
