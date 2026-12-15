import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_SRC = path.resolve(import.meta.dirname, '..', 'src');

const MODUL_7_13_DIRS = [
  'app/dashboard/kepuasan-mitra',
  'app/dashboard/publikasi',
  'app/dashboard/perjalanan-dinas',
  'app/dashboard/rka',
  'app/dashboard/rps',
  'app/dashboard/evaluasi-perkuliahan',
  'app/dashboard/aduan',
  'app/dashboard/kelola/aduan',
  'app/dashboard/pengaturan',
  'app/(public)/aduan',
  'app/(public)/mitra',
  'components/aduan',
  'components/perjalanan-dinas',
  'components/publikasi',
  'components/rka',
];

function collectTsFiles(relDirs) {
  const results = [];
  for (const rel of relDirs) {
    const abs = path.join(FRONTEND_SRC, rel);
    if (!fs.existsSync(abs)) continue;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) results.push(full);
      }
    };
    walk(abs);
  }
  return results;
}

function findTryFinallyWithoutCatch(source) {
  const issues = [];
  let i = 0;
  const len = source.length;

  const skipStringOrComment = (idx) => {
    const ch = source[idx];
    const next = source[idx + 1];
    if (ch === '/' && next === '/') {
      idx += 2;
      while (idx < len && source[idx] !== '\n') idx++;
      return idx;
    }
    if (ch === '/' && next === '*') {
      idx += 2;
      while (idx < len && !(source[idx] === '*' && source[idx + 1] === '/')) idx++;
      return idx + 2;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      idx++;
      while (idx < len) {
        if (source[idx] === '\\') {
          idx += 2;
          continue;
        }
        if (source[idx] === quote) return idx + 1;
        idx++;
      }
    }
    return idx;
  };

  const matchBraceBlock = (openIdx) => {
    let depth = 0;
    let j = openIdx;
    while (j < len) {
      const ch = source[j];
      if (ch === '/' || ch === "'" || ch === '"' || ch === '`') {
        const skipped = skipStringOrComment(j);
        if (skipped !== j) {
          j = skipped;
          continue;
        }
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return j;
      }
      j++;
    }
    return -1;
  };

  while (i < len) {
    if (source[i] === '/' || source[i] === "'" || source[i] === '"' || source[i] === '`') {
      const skipped = skipStringOrComment(i);
      if (skipped !== i) {
        i = skipped;
        continue;
      }
    }
    if (
      source.slice(i, i + 3) === 'try' &&
      (i === 0 || !/[A-Za-z0-9_$]/.test(source[i - 1])) &&
      !/[A-Za-z0-9_$]/.test(source[i + 3] || '')
    ) {
      let k = i + 3;
      while (k < len && /\s/.test(source[k])) k++;
      if (source[k] === '{') {
        const closeIdx = matchBraceBlock(k);
        if (closeIdx !== -1) {
          let after = closeIdx + 1;
          while (after < len) {
            if (/\s/.test(source[after])) {
              after++;
              continue;
            }
            if (source[after] === '/' && (source[after + 1] === '/' || source[after + 1] === '*')) {
              after = skipStringOrComment(after);
              continue;
            }
            break;
          }
          if (source.slice(after, after + 7) === 'finally' && !/[A-Za-z0-9_$]/.test(source[after + 7] || '')) {
            const line = source.slice(0, i).split('\n').length;
            issues.push(line);
          }
        }
      }
    }
    i++;
  }
  return issues;
}

function findThenWithoutCatch(source) {
  const issues = [];
  const lines = source.split('\n');
  // Check top-level promise chains (.then(...) that are not awaited/returned inside try-catch and have no .catch)
  const regex = /\.then\s*\(/g;
  let match;
  while ((match = regex.exec(source)) !== null) {
    const startIdx = match.index;
    // Inspect up to 1200 chars ahead to see if `.catch(` follows on the chain, or if preceded by `await` / `return`
    const before = source.slice(Math.max(0, startIdx - 180), startIdx);
    if (/\b(await|return)\s+[^;{]*$/s.test(before)) continue;
    // Walk balanced parens of .then(...) and any chained .then(...) / .finally(...)
    let cursor = startIdx;
    let hasCatch = false;
    while (cursor < source.length) {
      const dotMatch = source.slice(cursor).match(/^\.(then|catch|finally)\s*\(/);
      if (!dotMatch) break;
      const method = dotMatch[1];
      if (method === 'catch') {
        hasCatch = true;
        break;
      }
      let openParen = cursor + dotMatch[0].length - 1;
      let depth = 0;
      let p = openParen;
      while (p < source.length) {
        const c = source[p];
        if (c === "'" || c === '"' || c === '`') {
          const q = c;
          p++;
          while (p < source.length) {
            if (source[p] === '\\') { p += 2; continue; }
            if (source[p] === q) { p++; break; }
            p++;
          }
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') {
          depth--;
          if (depth === 0) {
            p++;
            break;
          }
        }
        p++;
      }
      while (p < source.length && /\s/.test(source[p])) p++;
      cursor = p;
    }
    if (!hasCatch) {
      const line = lines.slice(0, source.slice(0, startIdx).split('\n').length).length;
      issues.push(line);
    }
  }
  return issues;
}

test('client.ts auto-recovers stale role token on 403 mismatch and parses nested error.message', () => {
  const clientSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/api/client.ts'), 'utf8');
  assert.match(
    clientSrc,
    /response\.status === 403/,
    'client.ts harus me-refresh sesi peran secara otomatis saat 403 akibat token role tertinggal dari activeRole'
  );
  assert.match(
    clientSrc,
    /errorJson\.error\?\.message/,
    'client.ts harus membaca format galat PRD { error: { code, message } } selain message tingkat atas'
  );
});

test('Fitur mutu & tata kelola tidak memiliki blok try-finally tanpa catch yang menyebabkan unhandled ApiError', () => {
  const files = collectTsFiles(MODUL_7_13_DIRS);
  const offenders = [];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const lines = findTryFinallyWithoutCatch(src);
    if (lines.length > 0) {
      offenders.push(`${path.relative(FRONTEND_SRC, file)}:${lines.join(',')}`);
    }
  }
  assert.deepEqual(offenders, [], `Ditemukan try-finally tanpa catch:\n${offenders.join('\n')}`);
});

test('Fitur mutu & tata kelola tidak memiliki rantai Promise .then() tanpa .catch() yang memicu crash overlay client.ts:302', () => {
  const files = collectTsFiles(MODUL_7_13_DIRS);
  const offenders = [];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const lines = findThenWithoutCatch(src);
    if (lines.length > 0) {
      offenders.push(`${path.relative(FRONTEND_SRC, file)}:${lines.join(',')}`);
    }
  }
  assert.deepEqual(offenders, [], `Ditemukan .then() tanpa .catch():\n${offenders.join('\n')}`);
});

