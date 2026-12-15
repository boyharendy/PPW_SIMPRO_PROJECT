import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const css = read('app/globals.css');

test('DataTable memberi label tiap sel agar bisa tampil sebagai kartu di layar sempit', () => {
  const src = read('components/ui/DataTable.tsx');
  assert.match(src, /dt-responsive/);
  assert.match(src, /data-label=\{typeof col\.header === 'string'/);
  assert.match(src, /data-label="Aksi"/);
  assert.match(src, /dt-empty/);
});

test('Tabel → kartu mengikuti lebar wadah (container query), dua kolom di tablet', () => {
  assert.match(css, /\.governance-ui :has\(> table\.dt-responsive\)\s*\{\s*container-type: inline-size;/);
  assert.match(css, /@container dt \(max-width: 759px\)/);
  assert.match(css, /@container dt \(min-width: 560px\) and \(max-width: 759px\)[\s\S]*?grid-template-columns: repeat\(2/);
  assert.match(css, /td::before[\s\S]*?content: attr\(data-label\)/);
});

test('Isian di HP tidak memicu zoom iOS dan target sentuh cukup besar', () => {
  assert.match(css, /@media \(max-width: 639px\)[\s\S]*?:is\(input, select, textarea\)[\s\S]*?font-size: 16px/);
  assert.match(css, /@media \(max-width: 639px\), \(pointer: coarse\)[\s\S]*?min-height: 40px/);
  assert.match(css, /label:has\(> input\[type='radio'\]\)[\s\S]*?min-height: 36px/);
  assert.match(css, /\[role='tablist'\] > \[role='tab'\][\s\S]*?white-space: nowrap/);
});

test('Tabel manual fitur mutu & tata kelola yang padat ikut memakai mode kartu', () => {
  const rka = read('components/rka/RkaActivityList.tsx');
  assert.match(rka, /className="dt-responsive w-full text-xs"/);
  for (const label of ['Nama Pos', 'Kategori', 'Sumber Dana', 'Vol & Satuan', 'Nominal Pagu', 'Realisasi']) {
    assert.ok(rka.includes(`data-label="${label}"`), label);
  }
  const cpmk = read('components/evaluasi/EvalSidebarCards.tsx');
  assert.match(cpmk, /dt-responsive dt-form/);
  assert.match(cpmk, /aria-label=\{`Hapus CPMK baris \$\{i \+ 1\}`\}/);
});

test('Pemilih versi RKA tidak meluber di HP; Pengaturan masuk cakupan gaya fitur mutu & tata kelola', () => {
  const toolbar = read('components/rka/RkaVersionSummarySection.tsx');
  assert.match(toolbar, /min-w-0 flex-1 sm:flex-none truncate/);
  assert.match(read('app/dashboard/pengaturan/layout.tsx'), /GovernanceScope/);
});
