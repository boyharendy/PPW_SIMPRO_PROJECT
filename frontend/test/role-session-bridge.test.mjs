import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendSrcDir = path.resolve(__dirname, '../src');

test('Multi-role session bridge synchronizes Header role switcher with Go backend personas without login screen', () => {
  const endpointsPath = path.join(frontendSrcDir, 'lib/api/endpoints.ts');
  const clientPath = path.join(frontendSrcDir, 'lib/api/client.ts');
  const contextPath = path.join(frontendSrcDir, 'lib/context.tsx');
  const adminServicePath = path.join(frontendSrcDir, 'lib/api/services/admin.service.ts');
  const refServicePath = path.join(frontendSrcDir, 'lib/api/services/reference.service.ts');
  const apiIndexPath = path.join(frontendSrcDir, 'lib/api/index.ts');

  const endpoints = fs.readFileSync(endpointsPath, 'utf8');
  assert.match(endpoints, /ROLE_SESSION:\s*['"]\/auth\/role-session['"]/);
  assert.match(endpoints, /ADMIN:\s*\{/);
  assert.match(endpoints, /SETTINGS:\s*['"]\/admin\/settings['"]/);
  assert.match(endpoints, /USER_ROLES:\s*['"]\/admin\/user-roles['"]/);
  assert.match(endpoints, /AUDIT_LOGS:\s*['"]\/admin\/audit-logs['"]/);
  assert.match(endpoints, /VERIFICATION_QUEUE:\s*['"]\/publications\/verification-queue['"]/);
  assert.match(endpoints, /PLACEMENTS:\s*['"]\/surveys\/placements['"]/);
  assert.match(endpoints, /MANUAL_RESPONSE:\s*['"]\/surveys\/manual-responses['"]/);

  const client = fs.readFileSync(clientPath, 'utf8');
  assert.match(client, /ensureRoleSessionToken/);
  assert.match(client, /\/auth\/role-session/);
  assert.match(client, /simpro_token_role/);

  const context = fs.readFileSync(contextPath, 'utf8');
  assert.match(context, /DEFAULT_USER/);
  assert.match(context, /ROLE_PERSONAS/);
  assert.match(context, /a0000000-0000-0000-0000-000000000001/);
  assert.match(context, /a0000000-0000-0000-0000-000000000002/);
  assert.match(context, /a0000000-0000-0000-0000-000000000003/);
  assert.match(context, /a0000000-0000-0000-0000-000000000004/);
  assert.match(context, /a0000000-0000-0000-0000-000000000005/);

  assert.equal(fs.existsSync(adminServicePath), true, 'admin.service.ts must exist');
  assert.equal(fs.existsSync(refServicePath), true, 'reference.service.ts must exist');

  const apiIndex = fs.readFileSync(apiIndexPath, 'utf8');
  assert.match(apiIndex, /admin\.service/);
  assert.match(apiIndex, /reference\.service/);
});
