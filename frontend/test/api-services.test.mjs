import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('endpoints.ts defines all routes for governance features and shared endpoints', () => {
  const filePath = path.resolve('src/lib/api/endpoints.ts');
  assert.equal(fs.existsSync(filePath), true, 'endpoints.ts must exist');

  const content = fs.readFileSync(filePath, 'utf8');

  // Verify Kepuasan Mitra
  assert.match(content, /SURVEYS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/surveys['"]/);
  assert.match(content, /INVITATIONS:\s*['"]\/surveys\/invitations['"]/);
  assert.match(content, /\/surveys\/\$\{id\}\/recap/);

  // Verify Publikasi Ilmiah
  assert.match(content, /PUBLICATIONS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/publications['"]/);
  assert.match(content, /RECAP:\s*['"]\/publications\/recap['"]/);
  assert.match(content, /\/publications\/\$\{id\}\/verify/);

  // Verify Perjalanan Dinas
  assert.match(content, /TRIPS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/trips['"]/);
  assert.match(content, /RECAP:\s*['"]\/trips\/recap['"]/);
  assert.match(content, /\/trips\/\$\{id\}\/approve/);

  // Verify RKA Prodi
  assert.match(content, /RKA:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/rka['"]/);
  assert.match(content, /\/rka\/\$\{tahun\}\/serapan/);

  // Verify Review RPS
  assert.match(content, /RPS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/rps['"]/);
  assert.match(content, /\/rps\/\$\{id\}\/ratify/);

  // Verify Evaluasi Perkuliahan
  assert.match(content, /EVALUATIONS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/evaluations['"]/);
  assert.match(content, /\/evaluations\/class\/\$\{classId\}/);

  // Verify Layanan Aduan
  assert.match(content, /COMPLAINTS:\s*\{/);
  assert.match(content, /LIST:\s*['"]\/complaints['"]/);
  assert.match(content, /RECAP:\s*['"]\/complaints\/recap['"]/);
  assert.match(content, /\/complaints\/\$\{id\}\/dispositions/);

  // Verify Public Routes
  assert.match(content, /PUBLIC:\s*\{/);
  assert.match(content, /COMPLAINT_CREATE:\s*['"]\/public\/complaints['"]/);
  assert.match(content, /SURVEY_SUBMIT/);

  // Verify Modul 1-6 Routes
  assert.match(content, /PERWALIAN:\s*\{/);
  assert.match(content, /CLASS_LIST:\s*['"]\/perwalian\/kelas['"]/);
  assert.match(content, /BEASISWA:\s*\{/);
  assert.match(content, /RECIPIENTS:\s*['"]\/beasiswa\/recipients['"]/);
  assert.match(content, /PELANGGARAN:\s*\{/);
  assert.match(content, /RETENTION_PURGE:\s*['"]\/pelanggaran\/retention-purge['"]/);
  assert.match(content, /UKM:\s*\{/);
  assert.match(content, /DIRECTORIES:\s*['"]\/ukm\/directories['"]/);
  assert.match(content, /HIMPUNAN:\s*\{/);
  assert.match(content, /PROPOSAL_VERIFY/);
  assert.match(content, /SERTIFIKAT:\s*\{/);
  assert.match(content, /RECAP:\s*['"]\/sertifikat\/recap['"]/);
});
