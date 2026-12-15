import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

test('Original custom Toga SVG logo and curved blue Sidebar remain intact while SRMS theme powers the Dashboard & governance pages', () => {
  const logoCode = fs.readFileSync(
    path.join(frontendSrcDir, 'components/Logo/AnimatedSimproLogo.tsx'),
    'utf8'
  );
  const sidebarCode = fs.readFileSync(
    path.join(frontendSrcDir, 'components/layout/Sidebar.tsx'),
    'utf8'
  );
  const dashboardCode = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/page.tsx'),
    'utf8'
  );
  const headerCode = fs.readFileSync(
    path.join(frontendSrcDir, 'components/layout/Header.tsx'),
    'utf8'
  );

  // Header hamburger menu (garis 3) is hidden on desktop (lg:hidden) so it never duplicates AnimatedSimproLogo's toggle
  assert.match(headerCode, /lg:hidden[^>]*onClick=\{|\bonClick=\{[^}]+\}[^>]*className="[^"]*lg:hidden/);

  // Original custom logo (h-48 blue-600 + toga/book/cloud/shield SVG) preserved
  assert.match(logoCode, /h-48/);
  assert.match(logoCode, /#2563EB/);
  assert.match(logoCode, /simpro-toga-left/);
  assert.match(logoCode, /simpro-shield-s/);

  // Curved blue-600 sidebar preserved
  assert.match(sidebarCode, /bg-blue-600/);

  // SRMS reference theme widgets active on Dashboard Utama
  assert.match(dashboardCode, /SrmsWelcomeBanner/);
  assert.match(dashboardCode, /SrmsStatCard/);
  assert.match(dashboardCode, /SrmsNoticeBoard/);
  assert.match(dashboardCode, /SrmsAcademicCalendar/);
  assert.match(dashboardCode, /SrmsQuickAccess/);
  assert.match(dashboardCode, /SrmsQualityDonut/);
});

test('Governance dashboard pages use full workspace width without max-w-3xl/4xl half-page caps', () => {
  const modul7to13Dirs = [
    'kepuasan-mitra',
    'publikasi',
    'perjalanan-dinas',
    'rka',
    'rps',
    'evaluasi-perkuliahan',
    'aduan',
    'kelola',
    'pengaturan',
  ];

  const collectPages = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectPages(full));
      else if (entry.name === 'page.tsx') out.push(full);
    }
    return out;
  };

  for (const seg of modul7to13Dirs) {
    const segPath = path.join(frontendSrcDir, 'app/dashboard', seg);
    for (const pageFile of collectPages(segPath)) {
      const code = fs.readFileSync(pageFile, 'utf8');
      assert.doesNotMatch(
        code,
        /\bmax-w-(?:xl|2xl|3xl|4xl|5xl)\b/,
        `${path.relative(frontendSrcDir, pageFile)} must not cap page width with max-w-xl..5xl`
      );
    }
  }

  const tripCreateCode = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/perjalanan-dinas/baru/page.tsx'),
    'utf8'
  );
  const tripReportCode = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/perjalanan-dinas/[id]/laporan/page.tsx'),
    'utf8'
  );
  const aduanCode = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/aduan/page.tsx'),
    'utf8'
  );

  assert.match(tripCreateCode, /\bw-full\b/);
  assert.match(tripCreateCode, /\bxl:grid-cols-12\b/);
  assert.match(tripReportCode, /\bw-full\b/);
  assert.match(tripReportCode, /\bxl:grid-cols-12\b/);
  assert.match(aduanCode, /\bw-full\b/);
  assert.match(aduanCode, /\blg:grid-cols-12\b/);
});

test('Halaman Kepuasan Mitra tidak menampilkan kartu Rincian Skor per Aspek Kompetensi yang berlebihan', () => {
  const kepuasanCode = fs.readFileSync(
    path.join(frontendSrcDir, 'app/dashboard/kepuasan-mitra/page.tsx'),
    'utf8'
  );

  assert.doesNotMatch(kepuasanCode, /Rincian Skor per Aspek Kompetensi/);
  assert.doesNotMatch(kepuasanCode, /Pilih Instrumen Rekap/);
  assert.doesNotMatch(kepuasanCode, /MitraSurveyAnalyticsCard/);
  assert.match(kepuasanCode, /Ikhtisar Undangan & Respons Mitra/);
});

test('Seluruh halaman dan komponen RKA serta fitur mutu & tata kelola konsisten menggunakan SrmsStatCard (bukan StatCard lama)', () => {
  const targetDirs = [
    'app/dashboard/kepuasan-mitra',
    'app/dashboard/publikasi',
    'app/dashboard/perjalanan-dinas',
    'app/dashboard/rka',
    'app/dashboard/rps',
    'app/dashboard/evaluasi-perkuliahan',
    'app/dashboard/aduan',
    'app/dashboard/kelola',
    'app/dashboard/pengaturan',
    'components/rka',
    'components/perjalanan-dinas',
    'components/aduan',
    'components/evaluasi',
    'components/publikasi',
  ];

  const collectTsx = (dir) => {
    const out = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectTsx(full));
      else if (entry.name.endsWith('.tsx')) out.push(full);
    }
    return out;
  };

  for (const relDir of targetDirs) {
    for (const file of collectTsx(path.join(frontendSrcDir, relDir))) {
      const code = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(
        code,
        /from ['"]@\/components\/ui\/StatCard['"]/,
        `${path.relative(frontendSrcDir, file)} harus menggunakan SrmsStatCard agar konsisten`
      );
    }
  }
});
