import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');
const appDashboardDir = path.resolve(frontendSrcDir, 'app/dashboard');

function readResetTargetPages() {
  const src = fs.readFileSync(path.join(__dirname, 'reset-pages.test.mjs'), 'utf8');
  return Array.from(src.matchAll(/relPath:\s*'([^']+)'/g), (m) => ({ relPath: m[1] }));
}

const RESET_TARGET_PAGES = readResetTargetPages();

function pageRelPathToRoute(relPath) {
  const withoutPage = relPath.replace(/\/page\.tsx$/, '').replace(/^page\.tsx$/, '');
  const concrete = withoutPage
    .replaceAll('[tahun]', '2025')
    .replaceAll('[nomor]', '1')
    .replaceAll('[kelasId]', 'kls-01')
    .replaceAll('[id]', '123');
  return concrete ? `/dashboard/${concrete}` : '/dashboard';
}

function collectFilesRecursive(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (entry.isFile() && /\.(tsx?|mjs|js)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('GSAP, ScrollTrigger, Motion, and Lenis packages resolve with expected APIs', async () => {
  const gsapModule = await import('gsap');
  const gsap = gsapModule.default || gsapModule.gsap;
  const { ScrollTrigger } = await import('gsap/ScrollTrigger');
  const motionReact = await import('motion/react');
  const lenisModule = await import('lenis');
  const Lenis = lenisModule.default || lenisModule.Lenis;

  assert.equal(typeof gsap?.fromTo, 'function', 'gsap.fromTo must be a function');
  assert.equal(typeof gsap?.registerPlugin, 'function', 'gsap.registerPlugin must be a function');
  assert.ok(ScrollTrigger, 'ScrollTrigger must be exported from gsap/ScrollTrigger');
  assert.doesNotThrow(() => gsap.registerPlugin(ScrollTrigger), 'gsap.registerPlugin(ScrollTrigger) should succeed');

  assert.ok(motionReact.motion, 'motion must be exported from motion/react');
  assert.ok(motionReact.AnimatePresence, 'AnimatePresence must be exported from motion/react');
  assert.ok(motionReact.LayoutGroup, 'LayoutGroup must be exported from motion/react');
  assert.equal(typeof motionReact.MotionConfig, 'function', 'MotionConfig must be exported from motion/react');
  assert.equal(typeof motionReact.useReducedMotion, 'function', 'useReducedMotion must be exported from motion/react');

  assert.equal(typeof Lenis, 'function', 'Lenis default export must be a constructor function');
});

test('isAnimatedScopePath enables Dashboard Utama + Modul 7-13 and strictly excludes Modul 1-6', async () => {
  const { isAnimatedScopePath } = await import('../src/lib/animation-scope.ts');

  // Dashboard Utama
  assert.equal(isAnimatedScopePath('/dashboard'), true);
  assert.equal(isAnimatedScopePath('/dashboard/'), true);
  assert.equal(isAnimatedScopePath('/dashboard?role=KAPRODI'), true);

  // All 39 Modul 7-13 target routes + 2 public portals
  assert.equal(RESET_TARGET_PAGES.length, 39, 'Expected 39 target pages in reset-pages.test.mjs');
  for (const page of RESET_TARGET_PAGES) {
    const route = pageRelPathToRoute(page.relPath);
    assert.equal(isAnimatedScopePath(route), true, `Expected Modul 7-13 route ${route} to be animated`);
  }
  assert.equal(isAnimatedScopePath('/mitra/isi/tok-telkom-2025'), true);
  assert.equal(isAnimatedScopePath('/aduan/lacak'), true);

  // All Modul 1-6 routes MUST be excluded
  const modul1To6Routes = [
    '/dashboard/perwalian',
    '/dashboard/perwalian/rekap',
    '/dashboard/beasiswa',
    '/dashboard/beasiswa/jam-karya',
    '/dashboard/beasiswa/verifikasi',
    '/dashboard/beasiswa/rekap',
    '/dashboard/pelanggaran',
    '/dashboard/pelanggaran/sanksi-saya',
    '/dashboard/pelanggaran/verifikasi',
    '/dashboard/pelanggaran/retensi',
    '/dashboard/ukm',
    '/dashboard/ukm/keanggotaan',
    '/dashboard/ukm/rekap',
    '/dashboard/himpunan',
    '/dashboard/himpunan/proker',
    '/dashboard/himpunan/proposal',
    '/dashboard/himpunan/lpj',
    '/dashboard/himpunan/verifikasi',
    '/dashboard/himpunan/analisis',
    '/dashboard/sertifikat',
    '/dashboard/sertifikat/verifikasi',
    '/dashboard/sertifikat/rekap',
  ];

  for (const route of modul1To6Routes) {
    assert.equal(isAnimatedScopePath(route), false, `Modul 1-6 route ${route} MUST NOT be animated`);
  }

  // Non-target / unknown routes
  assert.equal(isAnimatedScopePath('/'), false);
  assert.equal(isAnimatedScopePath(''), false);
  assert.equal(isAnimatedScopePath(null), false);
  assert.equal(isAnimatedScopePath(undefined), false);
  assert.equal(isAnimatedScopePath('/dashboard/unknown'), false);
});

test('splitHeadingWords tokenizes headings per word cleanly', async () => {
  const { splitHeadingWords } = await import('../src/lib/animation-scope.ts');

  assert.deepEqual(
    splitHeadingWords('Selamat Datang, Dr. Ahmad!'),
    ['Selamat', 'Datang,', 'Dr.', 'Ahmad!']
  );
  assert.deepEqual(
    splitHeadingWords('  Rekap  &   Evaluasi\nCPMK '),
    ['Rekap', '&', 'Evaluasi', 'CPMK']
  );
  assert.deepEqual(splitHeadingWords('   '), []);
  assert.deepEqual(splitHeadingWords(''), []);
});

test('getViewportAnimationProfile harmonizes desktop, mobile, and reduced-motion behaviors', async () => {
  const { getViewportAnimationProfile, getStaggerDelay, getTabSwitchDirection } = await import(
    '../src/lib/animation-scope.ts'
  );

  const desktop = getViewportAnimationProfile({
    isDesktop: true,
    canHover: true,
    reducedMotion: false,
  });
  const mobile = getViewportAnimationProfile({
    isDesktop: false,
    canHover: false,
    reducedMotion: false,
  });
  const reduced = getViewportAnimationProfile({
    isDesktop: true,
    canHover: true,
    reducedMotion: true,
  });

  // Desktop profile
  assert.equal(desktop.lenis.enabled, true);
  assert.equal(desktop.lenis.smoothWheel, true);
  assert.equal(desktop.lenis.syncTouch, false);
  assert.equal(desktop.heading.enabled, true);
  assert.ok(desktop.heading.yOffset > 0);
  assert.ok(desktop.card.hover && desktop.card.hover.y < 0, 'Desktop pointer devices should get subtle hover lift');
  assert.ok(desktop.card.tap);
  assert.equal(desktop.card.viewportAmount, 'some');
  assert.equal(desktop.pageMorph.enabled, true);
  assert.ok(desktop.pageMorph.yOffset > 0);
  assert.ok(desktop.tabMorph.slideOffset > 0);
  assert.equal(desktop.tabMorph.pillSpring.type, 'spring');

  // Mobile profile (lighter amplitude, faster settle, no sticky hover on touch)
  assert.equal(mobile.lenis.enabled, true);
  assert.equal(mobile.lenis.syncTouch, false);
  assert.equal(mobile.heading.enabled, true);
  assert.ok(mobile.heading.yOffset < desktop.heading.yOffset, 'Mobile yOffset should be gentler than desktop');
  assert.ok(mobile.heading.duration < desktop.heading.duration, 'Mobile duration should be snappier than desktop');
  assert.equal(mobile.card.hover, undefined, 'Touch mobile must disable hover lift to prevent sticky hover');
  assert.ok(mobile.card.tap);
  assert.equal(mobile.card.viewportAmount, 'some');
  assert.equal(mobile.pageMorph.enabled, true);
  assert.ok(mobile.pageMorph.yOffset < desktop.pageMorph.yOffset);
  assert.ok(mobile.pageMorph.duration < desktop.pageMorph.duration);
  assert.ok(mobile.tabMorph.slideOffset < desktop.tabMorph.slideOffset);
  assert.ok(mobile.tabMorph.contentDuration < desktop.tabMorph.contentDuration);

  // Reduced motion profile
  assert.equal(reduced.lenis.enabled, false);
  assert.equal(reduced.heading.enabled, false);
  assert.equal(reduced.card.initialY, 0);
  assert.equal(reduced.card.hover, undefined);
  assert.equal(reduced.card.tap, undefined);
  assert.equal(reduced.pageMorph.enabled, false);
  assert.equal(reduced.pageMorph.yOffset, 0);
  assert.equal(reduced.tabMorph.slideOffset, 0);
  assert.equal(reduced.tabMorph.blurPx, 0);

  // Stagger delay helper clamping
  assert.equal(getStaggerDelay(0, 0.045, 0.24), 0);
  assert.equal(getStaggerDelay(-2, 0.045, 0.24), 0);
  assert.equal(getStaggerDelay(10, 0.045, 0.24), 0.24);

  // Directional tab switch helper
  const programKeys = ['ALL', 'KP', 'PSI', 'PDLK'];
  assert.equal(getTabSwitchDirection(programKeys, 'ALL', 'KP'), 1);
  assert.equal(getTabSwitchDirection(programKeys, 'KP', 'PDLK'), 1);
  assert.equal(getTabSwitchDirection(programKeys, 'PDLK', 'ALL'), -1);
  assert.equal(getTabSwitchDirection(programKeys, 'PSI', 'KP'), -1);
  assert.equal(getTabSwitchDirection(programKeys, 'KP', 'KP'), 0);
  assert.equal(getTabSwitchDirection(programKeys, 'UNKNOWN', 'KP'), 0);
});

test('Shared layouts/headers/cards integrate SmoothScrollProvider, WordRevealHeading, MotionCard, morphing switchers, and Modul 1-6 + Sidebar remain untouched', () => {
  const dashboardLayout = fs.readFileSync(path.join(appDashboardDir, 'layout.tsx'), 'utf8');
  const dashboardMain = fs.readFileSync(path.join(appDashboardDir, 'page.tsx'), 'utf8');
  const pageHeader = fs.readFileSync(path.join(frontendSrcDir, 'components/ui/PageHeader.tsx'), 'utf8');
  const statCard = fs.readFileSync(path.join(frontendSrcDir, 'components/ui/StatCard.tsx'), 'utf8');
  const publicShell = fs.readFileSync(path.join(frontendSrcDir, 'components/layout/PublicShell.tsx'), 'utf8');
  const sidebar = fs.readFileSync(path.join(frontendSrcDir, 'components/layout/Sidebar.tsx'), 'utf8');

  assert.ok(dashboardLayout.includes('SmoothScrollProvider'), 'DashboardLayout must wire SmoothScrollProvider');
  assert.ok(dashboardLayout.includes('MorphingPageTransition'), 'DashboardLayout must wire MorphingPageTransition');
  assert.ok(publicShell.includes('SmoothScrollProvider'), 'PublicShell must wire SmoothScrollProvider');
  assert.ok(publicShell.includes('MorphingPageTransition'), 'PublicShell must wire MorphingPageTransition');
  assert.ok(pageHeader.includes('WordRevealHeading'), 'PageHeader must render title via WordRevealHeading');
  assert.ok(statCard.includes('MotionCard'), 'StatCard must wrap card with MotionCard');
  const srms = fs.readFileSync(path.join(frontendSrcDir, 'components/srms/SrmsComponents.tsx'), 'utf8');
  assert.match(dashboardMain, /SrmsStatCard/, 'Dashboard Utama must use the shared animated cards');
  assert.ok(srms.includes('WordRevealHeading'), 'Dashboard headings must use WordRevealHeading');
  assert.ok(srms.includes('MotionCard'), 'Dashboard cards must use MotionCard');

  for (const forbidden of ['MorphingTabBar', 'MorphingTabContent', 'MorphingPageTransition', 'motion/react']) {
    assert.equal(sidebar.includes(forbidden), false, `Sidebar.tsx must NOT reference ${forbidden}`);
  }

  const morphingTargetFiles = [
    'app/dashboard/kepuasan-mitra/page.tsx',
    'app/dashboard/kepuasan-mitra/pengiriman/page.tsx',
    'app/dashboard/publikasi/page.tsx',
    'app/dashboard/perjalanan-dinas/page.tsx',
    'app/dashboard/perjalanan-dinas/rekap/page.tsx',
    'app/dashboard/rka/[tahun]/realisasi/page.tsx',
    'app/dashboard/rka/[tahun]/serapan/page.tsx',
    'components/rka/RkaVersionHistoryModal.tsx',
    'app/dashboard/rps/page.tsx',
    'app/dashboard/rps/rekap/page.tsx',
    'app/dashboard/evaluasi-perkuliahan/page.tsx',
  ];

  for (const relFile of morphingTargetFiles) {
    const content = fs.readFileSync(path.join(frontendSrcDir, relFile), 'utf8');
    assert.ok(content.includes('MorphingTabBar'), `${relFile} must use MorphingTabBar`);
    assert.ok(content.includes('MorphingTabContent'), `${relFile} must use MorphingTabContent`);
  }

  const excludedModules = ['perwalian', 'beasiswa', 'pelanggaran', 'ukm', 'himpunan', 'sertifikat'];
  const forbiddenTokens = [
    'gsap',
    'ScrollTrigger',
    'motion/react',
    'lenis',
    'WordRevealHeading',
    'MotionCard',
    'SmoothScrollProvider',
    'MorphingTabBar',
    'MorphingTabContent',
    'MorphingPageTransition',
  ];

  for (const modDir of excludedModules) {
    const files = collectFilesRecursive(path.join(appDashboardDir, modDir));
    assert.ok(files.length > 0, `Expected Modul 1-6 folder ${modDir} to exist`);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const token of forbiddenTokens) {
        assert.equal(
          content.includes(token),
          false,
          `Modul 1-6 file ${path.relative(frontendSrcDir, file)} must NOT reference ${token}`
        );
      }
    }
  }
});

test('Sidebar keeps symmetrical collapsed active box geometry and integrates GSAP, Anime.js, Motion, and Lenis cleanly', () => {
  const sidebar = fs.readFileSync(path.join(frontendSrcDir, 'components/layout/Sidebar.tsx'), 'utf8');

  assert.ok(sidebar.includes('simpro-nav-item-shell'), 'Sidebar must use .simpro-nav-item-shell for consistent geometry');
  assert.ok(sidebar.includes('w-10 h-10 mx-auto px-0'), 'Collapsed sidebar items must use centered 40x40 square geometry');
  assert.equal(
    sidebar.includes('simpro-nav-text-container flex-1 min-w-0 flex items-center justify-between ml-2.5'),
    false,
    'Collapsed label container must not carry ml-2.5 offset'
  );

  assert.ok(sidebar.includes('gsap.timeline'), 'Sidebar must choreograph expand/collapse with gsap.timeline');
  assert.ok(sidebar.includes('gsap.context'), 'Sidebar must clean up GSAP timeline with gsap.context');
  assert.ok(sidebar.includes("from 'animejs'"), 'Sidebar must use Anime.js for icon cascade');
  assert.ok(sidebar.includes("from 'motion'"), 'Sidebar must use vanilla motion for tactile spring interactions');
  assert.equal(sidebar.includes('[0.95, 1.02, 1]'), false, 'Motion spring animations must use at most two keyframes');
  assert.ok(sidebar.includes('lenis.destroy()'), 'Sidebar must clean up Lenis smooth scrolling on unmount');
  assert.equal(sidebar.includes('\u2014'), false, 'Sidebar.tsx must not contain em dash characters');
});

test('Judul tidak memakai ScrollTrigger agar tidak hilang saat data dimuat ulang', () => {
  const heading = fs.readFileSync(path.join(frontendSrcDir, 'components/motion/WordRevealHeading.tsx'), 'utf8');
  assert.equal(heading.includes("from 'gsap/ScrollTrigger'"), false);
  assert.ok(heading.includes('IntersectionObserver'));
});
