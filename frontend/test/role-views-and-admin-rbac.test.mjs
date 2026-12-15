import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');
const backendDir = path.resolve(__dirname, '../../backend');

function readFrontend(relPath) {
  return fs.readFileSync(path.join(frontendSrcDir, relPath), 'utf8');
}

function readBackend(relPath) {
  return fs.readFileSync(path.join(backendDir, relPath), 'utf8');
}

test('RBAC 1: Admin Prodi can access /dashboard/pengaturan/peran and manage operational base roles while blocked from KAPRODI/PGL-K escalation', () => {
  const nav = readFrontend('lib/navigation.ts');
  const peranPage = readFrontend('app/dashboard/pengaturan/peran/page.tsx');
  const accountSection = readFrontend('components/pengaturan/AccountRoleSection.tsx');
  const router = readBackend('internal/delivery/http/router.go');
  const handler = readBackend('internal/delivery/http/handler/admin_handler.go');

  // Navigation opens /dashboard/pengaturan/peran to KAPRODI & ADMIN_PRODI
  assert.match(nav, /href:\s*'\/dashboard\/pengaturan\/peran'[\s\S]*?roles:\s*\[[^\]]*'ADMIN_PRODI'[^\]]*\]/);

  // UI: per-account multi-role editor driven by the shared role catalogue
  const catalog = readFrontend('lib/role-catalog.ts');
  assert.match(peranPage, /isAdminProdi/);
  assert.match(peranPage, /AccountRoleSection/);
  assert.match(peranPage, /setAccountRoles/);
  assert.match(accountSection, /ROLE_CATALOG/);
  assert.match(accountSection, /canManageRole\(actorRole/);
  assert.match(accountSection, /Peran akun sendiri tidak dapat diubah/);
  for (const role of ['MAHASISWA', 'DOSEN', 'GKM', 'KOORDINATOR_KP_PSI_PDLK']) {
    assert.match(catalog, new RegExp(`role: '${role}'[^}]*authority: 'OPERASIONAL'`));
  }
  // KAPRODI/ADMIN_PRODI are structural (never editable); PGL & Verifikator are Kaprodi mandates
  assert.match(catalog, /role: 'KAPRODI'[^}]*authority: 'STRUKTURAL'/);
  assert.match(catalog, /role: 'ADMIN_PRODI'[^}]*authority: 'STRUKTURAL'/);
  assert.match(catalog, /role: 'PENGELOLA_ADUAN'[^}]*authority: 'MANDAT_KAPRODI'/);
  assert.match(catalog, /role: 'DOSEN_VERIFIKATOR'[^}]*authority: 'MANDAT_KAPRODI'/);
  assert.match(catalog, /actorRole === 'ADMIN_PRODI'\) return authority === 'OPERASIONAL'/);

  // Backend enforces server-side RBAC on /admin/user-roles and /admin/audit-logs
  assert.match(router, /admin\.POST\("\/user-roles",\s*allow\(model\.RoleKaprodi,\s*model\.RoleAdminProdi\)/);
  assert.match(handler, /AssignUserRoleByActor/);
  assert.match(handler, /RevokeUserRoleByActor/);
  assert.match(router, /admin\.PUT\("\/accounts\/:id\/roles",\s*allow\(model\.RoleKaprodi,\s*model\.RoleAdminProdi\)/);
  assert.match(handler, /SetAccountRoles/);
});

test('Role views 2: Kepuasan Mitra, Publikasi, and RKA differentiate KPIs, scope, and actions by role', () => {
  const mitra = readFrontend('app/dashboard/kepuasan-mitra/page.tsx');
  const publikasi = readFrontend('app/dashboard/publikasi/page.tsx');
  const rka = readFrontend('app/dashboard/rka/page.tsx');

  // Koordinator sees operational controls; Kaprodi focuses on quality monitoring.
  // (Kartu KPI dihapus atas keputusan desain; rekap indeks kini ada di SurveyRecapPanel.)
  assert.match(mitra, /isKoordinator\s*\?/, 'kepuasan mitra should adapt header/actions for Koordinator vs Kaprodi');
  assert.match(mitra, /Pengiriman &amp; Input/, 'Koordinator in kepuasan mitra should have distribution & input action');

  // Publikasi: Mahasiswa strictly sees own publications; Dosen gets Karya Saya / Semua scope
  assert.match(publikasi, /isMahasiswa/, 'publikasi must handle MAHASISWA role explicitly');
  assert.match(publikasi, /dicatat_oleh\s*===\s*user\.id/, 'Mahasiswa must be scoped to own publications');
  assert.match(publikasi, /Karya Saya/, 'Dosen in publikasi should have Karya Saya scope switcher');

  // Admin Prodi focuses on Realisasi/Draf; Kaprodi focuses on Pengesahan/Serapan
  assert.match(rka, /Tinjau &amp; Sahkan/, 'Kaprodi in RKA should have quick ratification action');
  assert.match(rka, /Catat Realisasi/, 'Admin Prodi in RKA should have quick Catat Realisasi action');
  assert.match(rka, /Monitoring Serapan/, 'Kaprodi in RKA should have quick Monitoring Serapan action');
});

test('Role views 3: Review RPS, Evaluasi Perkuliahan, and Layanan Aduan adapt KPIs, default filters, and actions by role', () => {
  const rps = readFrontend('app/dashboard/rps/page.tsx');
  const evaluasi = readFrontend('app/dashboard/evaluasi-perkuliahan/page.tsx');
  const caseList = readFrontend('components/aduan/CaseList.tsx');

  // Dosen scope + Kaprodi ratification focus + GKM review focus
  assert.match(rps, /Siap Disahkan/, 'Kaprodi in review RPS should highlight RPS ready for ratification');
  assert.match(rps, /isKaprodi/, 'review RPS must differentiate Kaprodi vs GKM vs Dosen');
  assert.match(rps, /Mata Kuliah Saya/, 'Dosen in review RPS should have Mata Kuliah Saya scope');

  // tampilan dibedakan untuk Dosen vs GKM/Kaprodi, dengan filter status pelaporan & tinjauan
  assert.match(evaluasi, /isGkmOrKaprodi/, 'evaluasi perkuliahan must differentiate GKM/Kaprodi vs Dosen');
  assert.match(evaluasi, /Selesai Ditinjau/, 'GKM in evaluasi perkuliahan should be able to filter reviewed evaluations');

  // Kaprodi escalation quick filter
  assert.match(caseList, /Hanya Eskalasi/, 'Kaprodi in layanan aduan should have 1-click escalation filter');
});
