import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

test('Endpoint admin tersedia dan sesi hanya berasal dari halaman login', () => {
  const endpointsPath = path.join(frontendSrcDir, 'lib/api/endpoints.ts');
  const clientPath = path.join(frontendSrcDir, 'lib/api/client.ts');
  const contextPath = path.join(frontendSrcDir, 'lib/context.tsx');
  const adminServicePath = path.join(frontendSrcDir, 'lib/api/services/admin.service.ts');
  const refServicePath = path.join(frontendSrcDir, 'lib/api/services/reference.service.ts');
  const apiIndexPath = path.join(frontendSrcDir, 'lib/api/index.ts');

  const endpoints = fs.readFileSync(endpointsPath, 'utf8');
  assert.match(endpoints, /ADMIN:\s*\{/);
  assert.match(endpoints, /SETTINGS:\s*['"]\/admin\/settings['"]/);
  assert.match(endpoints, /USER_ROLES:\s*['"]\/admin\/user-roles['"]/);
  assert.match(endpoints, /AUDIT_LOGS:\s*['"]\/admin\/audit-logs['"]/);
  assert.match(endpoints, /VERIFICATION_QUEUE:\s*['"]\/publications\/verification-queue['"]/);
  assert.match(endpoints, /PLACEMENTS:\s*['"]\/surveys\/placements['"]/);
  assert.match(endpoints, /MANUAL_RESPONSE:\s*['"]\/surveys\/manual-responses['"]/);

  // Tidak ada lagi sesi tanpa kata sandi atau identitas bawaan di aplikasi.
  for (const file of [endpointsPath, clientPath, contextPath]) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /role-session|a0000000-0000/);
  }

  assert.equal(fs.existsSync(adminServicePath), true, 'admin.service.ts must exist');
  assert.equal(fs.existsSync(refServicePath), true, 'reference.service.ts must exist');

  const apiIndex = fs.readFileSync(apiIndexPath, 'utf8');
  assert.match(apiIndex, /admin\.service/);
  assert.match(apiIndex, /reference\.service/);
});
