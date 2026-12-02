import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

test('Halaman login (SessionGate) dihapus dan akses root langsung ke /dashboard tanpa login', () => {
  const sessionGatePath = path.join(frontendSrcDir, 'components/layout/SessionGate.tsx');
  const devPreviewPath = path.join(frontendSrcDir, 'lib/dev-preview.ts');
  const dashboardLayoutPath = path.join(frontendSrcDir, 'app/dashboard/layout.tsx');
  const rootPagePath = path.join(frontendSrcDir, 'app/page.tsx');
  const contextPath = path.join(frontendSrcDir, 'lib/context.tsx');
  const apiClientPath = path.join(frontendSrcDir, 'lib/api/client.ts');

  assert.equal(
    fs.existsSync(sessionGatePath),
    false,
    'SessionGate.tsx (halaman login) harus dihapus'
  );
  assert.equal(
    fs.existsSync(devPreviewPath),
    false,
    'dev-preview.ts tidak lagi diperlukan saat login dihapus'
  );

  const dashboardLayout = fs.readFileSync(dashboardLayoutPath, 'utf8');
  assert.equal(
    dashboardLayout.includes('SessionGate'),
    false,
    'DashboardLayout tidak boleh membungkus dengan SessionGate'
  );

  const rootPage = fs.readFileSync(rootPagePath, 'utf8');
  assert.ok(
    rootPage.includes("redirect('/dashboard')"),
    'Root page (/) harus langsung redirect ke /dashboard'
  );

  const contextCode = fs.readFileSync(contextPath, 'utf8');
  assert.equal(
    contextCode.includes('isLocalDevPreview'),
    false,
    'AppProvider tidak boleh bergantung pada pengecekan localhost isLocalDevPreview'
  );
  assert.ok(
    contextCode.includes('DEFAULT_USER'),
    'AppProvider harus langsung memakai DEFAULT_USER aktif tanpa layar login'
  );

  const apiClientCode = fs.readFileSync(apiClientPath, 'utf8');
  assert.equal(
    apiClientCode.includes('isLocalDevPreview'),
    false,
    'api/client.ts tidak boleh memblokir token dengan isLocalDevPreview'
  );

  const envDevPath = path.resolve(__dirname, '../.env.development');
  assert.equal(
    fs.existsSync(envDevPath),
    false,
    'frontend/.env.development (NEXT_PUBLIC_DEV_SKIP_LOGIN) tidak lagi berlaku dan harus dihapus'
  );
});

test('Sidebar menjaga badge dinamis agar bebas hydration mismatch antara SSR dan client', () => {
  const sidebarPath = path.join(frontendSrcDir, 'components/layout/Sidebar.tsx');
  const sidebarCode = fs.readFileSync(sidebarPath, 'utf8');

  assert.ok(
    sidebarCode.includes('useSyncExternalStore'),
    'Sidebar.tsx harus memakai useSyncExternalStore agar pembacaan storageSync di badge tidak memicu hydration mismatch'
  );
  assert.ok(
    sidebarCode.includes('if (!isHydrated'),
    'getItemBadge di Sidebar.tsx harus mengembalikan 0 sebelum client hydration selesai'
  );
});
