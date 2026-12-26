import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  academicYearOptions,
  currentAcademicYear,
  currentPeriodLabel,
  currentPeriodValue,
  isAcademicYear,
  monthCells,
  parseNewPeriod,
  periodOptions,
  semesterDates,
} from '../src/lib/academic-period.ts';
import { formFundingSource, splitFundingNote, tripFundingLabel, tripPurpose, withFundingNote } from '../src/lib/trip-funding.ts';
import { contributionProblem } from '../src/lib/publication-utils.ts';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const day = (y, m, d) => new Date(y, m - 1, d);

test('Periode mengikuti tanggal, termasuk pergantian tahun dan semester', () => {
  assert.equal(currentPeriodLabel(day(2026, 12, 25)), 'Ganjil 2026/2027');
  assert.equal(currentPeriodLabel(day(2027, 1, 31)), 'Ganjil 2026/2027');
  assert.equal(currentPeriodLabel(day(2027, 2, 1)), 'Genap 2026/2027');
  assert.equal(currentPeriodLabel(day(2027, 7, 31)), 'Genap 2026/2027');
  assert.equal(currentAcademicYear(day(2027, 8, 1)), '2027/2028');
  assert.ok(isAcademicYear('2026/2027') && !isAcademicYear('2026/2028'));
  assert.deepEqual(semesterDates('2026/2027', 'GENAP'), { mulai: '2027-02-01', selesai: '2027-07-31' });
});

test('Pilihan tahun dimulai dari tahun ini dan tahun depan', () => {
  assert.deepEqual(academicYearOptions(['2024/2025', undefined, '2026/2027'], day(2026, 12, 25)), ['2026/2027', '2027/2028', '2024/2025']);
});

test('Periode yang belum tersimpan tetap bisa dipilih', () => {
  const now = day(2026, 12, 25);
  const saved = [
    { id: 'lama', tahun_akademik: '2024/2025', semester: 'GANJIL' },
    { id: 'kini', tahun_ajaran: '2026/2027', semester: 'GANJIL' },
  ];
  const options = periodOptions(saved, now);
  assert.deepEqual(options.map((o) => o.label), ['2026/2027 — Ganjil', '2026/2027 — Genap', '2027/2028 — Ganjil', '2027/2028 — Genap', '2024/2025 — Ganjil']);
  assert.equal(currentPeriodValue(saved, now), 'kini');
  assert.deepEqual(parseNewPeriod(options[2].value), { year: '2027/2028', semester: 'GANJIL' });
  assert.equal(parseNewPeriod('kini'), null);
});

test('Kalender memuat hari yang benar', () => {
  const now = day(2026, 12, 25);
  const cells = monthCells(2026, 11, now);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.findIndex((c) => !c.muted), 1); // 1 Desember 2026 jatuh pada Selasa
  assert.deepEqual(cells.filter((c) => c.today).map((c) => c.day), [25]);
  const feb = monthCells(2027, 1, now);
  assert.equal(feb.filter((c) => !c.muted).length, 28);
  assert.ok(feb.every((c) => !c.today));
});

test('Tidak ada tahun yang tertanam pada bagian bersama', () => {
  for (const file of ['components/layout/Header.tsx', 'components/layout/Sidebar.tsx', 'components/srms/SrmsDashboardWidgets.tsx', 'components/srms/QuickReferenceModals.tsx', 'app/dashboard/page.tsx']) {
    assert.doesNotMatch(read(file), /202\d\/202\d|November 2026|24\/25|period-20/, file);
  }
});

test('Keterangan sumber dana lainnya tersimpan dan terbaca kembali', () => {
  const text = withFundingNote('Menjadi pemakalah', 'Sponsor A');
  assert.match(text, /Sumber dana lainnya: Sponsor A$/);
  assert.deepEqual(splitFundingNote(text), { maksud: 'Menjadi pemakalah', note: 'Sponsor A' });
  assert.deepEqual(splitFundingNote('Rapat'), { maksud: 'Rapat', note: '' });
  // Pengajuan lama tetap bisa diedit walau pilihannya sudah disederhanakan.
  assert.deepEqual(formFundingSource('HIBAH', ''), { source: 'LAINNYA', note: 'Hibah' });
  assert.deepEqual(formFundingSource('LAINNYA', 'Sponsor A'), { source: 'LAINNYA', note: 'Sponsor A' });
  assert.deepEqual(formFundingSource('RKA_PRODI', ''), { source: 'RKA_PRODI', note: '' });
  assert.deepEqual(formFundingSource(undefined, ''), { source: '', note: '' });
  const trip = { sumber_dana: 'LAINNYA', maksud_kegiatan: text };
  assert.equal(tripFundingLabel(trip), 'Lainnya: Sponsor A');
  assert.equal(tripPurpose(trip), 'Menjadi pemakalah');
  assert.equal(tripFundingLabel({ sumber_dana: 'RKA_PRODI', maksud_kegiatan: 'Rapat' }), 'RKA Prodi');
  assert.equal(withFundingNote('Rapat', ''), 'Rapat');
});

test('Kontribusi penulis kosong semua atau berjumlah 100', () => {
  assert.equal(contributionProblem([undefined, undefined]), null);
  assert.equal(contributionProblem([33.33, 33.33, 33.34]), null);
  assert.match(contributionProblem([70, undefined]), /semua penulis/);
  assert.match(contributionProblem([70, 20]), /90%/);
});
