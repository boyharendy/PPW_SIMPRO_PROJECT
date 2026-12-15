import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

function readSrc(relPath) {
  return fs.readFileSync(path.join(frontendSrcDir, relPath), 'utf8');
}

function collectTsxFiles(relDirs) {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.tsx')) out.push(full);
    }
  };
  for (const rel of relDirs) walk(path.join(frontendSrcDir, rel));
  return out;
}

const MODUL_7_13_DIRS = [
  'app/dashboard/kepuasan-mitra',
  'app/dashboard/publikasi',
  'app/dashboard/perjalanan-dinas',
  'app/dashboard/rka',
  'app/dashboard/rps',
  'app/dashboard/evaluasi-perkuliahan',
  'app/dashboard/aduan',
  'app/dashboard/kelola',
  'app/dashboard/pengaturan',
  'components/publikasi',
  'components/perjalanan-dinas',
  'components/rka',
  'components/evaluasi',
  'components/aduan',
];

test('Governance UI consistency 1: Zero uppercase tracking-wider labels and zero stray purple/violet/indigo colors across governance pages', () => {
  const files = collectTsxFiles(MODUL_7_13_DIRS);
  assert.ok(files.length >= 50, 'Expected governance TSX files to be scanned');

  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8');
    const rel = path.relative(frontendSrcDir, file);
    assert.doesNotMatch(
      code,
      /uppercase[^>]*tracking-|tracking-wider[^>]*uppercase|tracking-widest/,
      `${rel} must use sentence case instead of uppercase tracking-wider`
    );
    assert.doesNotMatch(
      code,
      /\b(?:indigo|violet|purple)-(?:50|100|200|500|600|700|800|900)\b/,
      `${rel} must use cohesive cobalt/neutral/semantic palette instead of stray purple/violet/indigo`
    );
  }
});

test('Governance UI consistency 2: Tables and Modals deliver accessible Escape-to-close, safe row-click, Lucide empty state, and tabular numbers', () => {
  const modal = readSrc('components/ui/Modal.tsx');
  const table = readSrc('components/ui/DataTable.tsx');
  const copyDialog = readSrc('components/ui/CopyOnceDialog.tsx');

  assert.match(modal, /['"]Escape['"]/, 'Modal must support closing with Escape key');
  assert.match(modal, /role="dialog"/, 'Modal must expose role="dialog"');
  assert.match(modal, /aria-modal="true"/, 'Modal must expose aria-modal="true"');

  assert.doesNotMatch(table, /📭/, 'DataTable must replace 📭 emoji with a crisp Lucide icon');
  assert.doesNotMatch(table, /hover:bg-indigo-50/, 'DataTable must use neutral hover tint');
  assert.doesNotMatch(table, /opacity-0\s+group-hover:opacity-100/, 'DataTable actions must stay visible for touch/keyboard UX');
  assert.match(table, /tabular-nums/, 'DataTable must use tabular-nums');
  assert.match(table, /closest\(/, 'DataTable onRowClick must ignore clicks on nested buttons/links');

  assert.doesNotMatch(copyDialog, /[A-Za-z0-9]!/, 'CopyOnceDialog must avoid exclamation marks');
  assert.doesNotMatch(copyDialog, /uppercase\s+tracking-wider/, 'CopyOnceDialog must use sentence case');
});

test('Governance UI consistency 3: Core module tables provide instant search filtering and direct row-click navigation', () => {
  const mitra = readSrc('app/dashboard/kepuasan-mitra/page.tsx');
  const pengiriman = readSrc('app/dashboard/kepuasan-mitra/pengiriman/page.tsx');
  const publikasi = readSrc('app/dashboard/publikasi/page.tsx');
  const trips = readSrc('app/dashboard/perjalanan-dinas/page.tsx');
  const rka = readSrc('app/dashboard/rka/page.tsx');
  const rps = readSrc('app/dashboard/rps/page.tsx');
  const evaluasi = readSrc('app/dashboard/evaluasi-perkuliahan/page.tsx');
  const caseList = readSrc('components/aduan/CaseList.tsx');

  assert.match(mitra, /onRowClick/, 'Kepuasan Mitra table must support row click to open detail');
  assert.match(mitra, /type="search"/, 'Kepuasan Mitra must provide quick search input');

  assert.match(pengiriman, /type="search"/, 'Pengiriman Mitra must provide quick search input');
  assert.match(publikasi, /onRowClick/, 'Publikasi table must support row click to open detail');

  assert.match(trips, /onRowClick/, 'Perjalanan Dinas table must support row click to open detail');
  assert.match(trips, /type="search"/, 'Perjalanan Dinas must provide quick search input');

  assert.match(rka, /onRowClick/, 'RKA table must support row click to open year detail');
  assert.doesNotMatch(rka, /Kalkulasi otomatis pos/, 'RKA table must remove repetitive "Kalkulasi otomatis pos" subtext');

  assert.match(rps, /onRowClick/, 'RPS table must support row click to open detail');
  assert.match(rps, /type="search"/, 'RPS must provide quick search input');

  assert.match(evaluasi, /onRowClick/, 'Evaluasi Perkuliahan table must support row click');
  assert.match(evaluasi, /type="search"/, 'Evaluasi Perkuliahan must provide quick search input');

  assert.match(caseList, /onRowClick/, 'Antrean Aduan table must support row click to open case');
  assert.match(caseList, /type="search"/, 'Antrean Aduan must provide quick search input');
});

test('Governance UI consistency 4: Zero unreadable 10px micro-text on primary governance tables and modals', () => {
  const checkedFiles = [
    'app/dashboard/rka/page.tsx',
    'app/dashboard/perjalanan-dinas/page.tsx',
    'app/dashboard/perjalanan-dinas/persetujuan/page.tsx',
    'app/dashboard/perjalanan-dinas/rekap/page.tsx',
    'components/perjalanan-dinas/TripApprovalModal.tsx',
    'components/perjalanan-dinas/TripCompletenessModal.tsx',
  ];

  for (const rel of checkedFiles) {
    const code = readSrc(rel);
    assert.doesNotMatch(
      code,
      /text-\[10px\]/,
      `${rel} must avoid unreadable 10px text (use text-[11px] or text-xs)`
    );
  }
});

test('Governance UI consistency 5: Sub-feature pages render an icon-only back arrow beside the PageHeader title instead of a floating text link above it', () => {
  const pageHeader = readSrc('components/ui/PageHeader.tsx');
  assert.match(pageHeader, /backHref\?:/, 'PageHeader must accept backHref prop');
  assert.match(pageHeader, /<ArrowLeft\b/, 'PageHeader must render icon-only ArrowLeft when backHref is passed');

  const subPages = [
    'app/dashboard/kepuasan-mitra/instrumen/page.tsx',
    'app/dashboard/kepuasan-mitra/instrumen/[id]/page.tsx',
    'app/dashboard/kepuasan-mitra/pengiriman/page.tsx',
    'app/dashboard/publikasi/baru/page.tsx',
    'app/dashboard/publikasi/rekap/page.tsx',
    'app/dashboard/publikasi/review-saya/page.tsx',
    'app/dashboard/publikasi/verifikasi/page.tsx',
    'app/dashboard/publikasi/[id]/page.tsx',
    'app/dashboard/perjalanan-dinas/baru/page.tsx',
    'app/dashboard/perjalanan-dinas/persetujuan/page.tsx',
    'app/dashboard/perjalanan-dinas/[id]/page.tsx',
    'app/dashboard/perjalanan-dinas/[id]/laporan/page.tsx',
    'app/dashboard/rka/[tahun]/page.tsx',
    'app/dashboard/rka/[tahun]/realisasi/page.tsx',
    'app/dashboard/rka/[tahun]/serapan/page.tsx',
    'app/dashboard/rka/[tahun]/versi/[nomor]/page.tsx',
    'app/dashboard/rka/[tahun]/versi-kerja/page.tsx',
    'app/dashboard/rps/ajukan/page.tsx',
    'app/dashboard/rps/rekap/page.tsx',
    'app/dashboard/rps/review-saya/page.tsx',
    'app/dashboard/rps/review/[id]/page.tsx',
    'app/dashboard/rps/[id]/page.tsx',
    'app/dashboard/evaluasi-perkuliahan/rekap/page.tsx',
    'app/dashboard/evaluasi-perkuliahan/[kelasId]/page.tsx',
    'app/dashboard/kelola/aduan/rekap/page.tsx',
    'app/dashboard/kelola/aduan/[id]/page.tsx',
  ];

  for (const rel of subPages) {
    const code = readSrc(rel);
    assert.match(code, /backHref=/, `${rel} must pass backHref to PageHeader`);
    assert.doesNotMatch(
      code,
      /<ArrowLeft[^>]*\/>\s*(?:Kembali ke|Daftar Perjalanan)/,
      `${rel} must not render floating "<ArrowLeft /> Kembali ke ..." text link above PageHeader`
    );
  }

  for (const rel of [
    'app/dashboard/rka/[tahun]/page.tsx',
    'app/dashboard/rka/[tahun]/realisasi/page.tsx',
    'app/dashboard/rka/[tahun]/serapan/page.tsx',
    'app/dashboard/rka/[tahun]/versi/[nomor]/page.tsx',
    'app/dashboard/kepuasan-mitra/instrumen/[id]/page.tsx',
    'app/dashboard/evaluasi-perkuliahan/[kelasId]/page.tsx',
  ]) {
    const code = readSrc(rel);
    assert.doesNotMatch(
      code,
      /\bbadge=\{/,
      `${rel} must not render redundant status badge beside PageHeader title`
    );
  }
});
