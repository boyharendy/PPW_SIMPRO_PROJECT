import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isPortListening(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

// Server pengembangan yang terhubung ke Supabase bersama tidak dibuka ke jaringan.
function storesInSupabase() {
  if (process.env.SIMPRO_LOCAL_STORE) return process.env.SIMPRO_LOCAL_STORE.trim() === 'supabase';
  try {
    const env = readFileSync(path.join(rootDir, 'backend', '.env'), 'utf8');
    return /^\s*SIMPRO_LOCAL_STORE\s*=\s*["']?supabase\b/m.test(env);
  } catch {
    return false;
  }
}

const frontendOnly = process.argv.includes('--frontend');
const children = [];
let backendProc;
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  // Di Windows, menghentikan `go run` tidak ikut menghentikan server yang dijalankannya. Tanpa ini
  // backend lama tertinggal di port 8080 dan dipakai lagi oleh `npm run dev` berikutnya.
  if (process.platform === 'win32' && backendProc?.pid && backendProc.exitCode === null) {
    spawnSync('taskkill', ['/PID', String(backendProc.pid), '/T', '/F'], { stdio: 'ignore' });
  }
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGINT');
    }
  }
  process.exitCode = code;
}

process.on('SIGINT', () => shutdown(130));
process.on('SIGTERM', () => shutdown(143));

const backendBusy = await isPortListening(8080);
if (frontendOnly) {
  console.log('[SIMPRO] Menjalankan Frontend saja.');
} else if (backendBusy) {
  console.log('[SIMPRO] Backend Go sudah aktif pada port 8080 — melanjutkan langsung ke Frontend.');
  console.log('[SIMPRO] Bila kode backend baru diubah, hentikan backend itu dulu agar versi barunya terpakai.');
} else {
  backendProc = spawn(process.execPath, [path.join(rootDir, 'backend', 'dev.mjs')], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  children.push(backendProc);
  backendProc.on('exit', (code) => {
    if (!shuttingDown && code && code !== 0) {
      console.warn(`[SIMPRO] Proses backend berhenti (kode ${code}). Mode fallback frontend tetap aktif.`);
    }
  });
}

const frontendDir = path.join(rootDir, 'frontend');
// npm workspaces dapat memasang Next.js di node_modules root maupun frontend.
const nextBin = createRequire(path.join(frontendDir, 'package.json')).resolve('next/dist/bin/next');
const nextArgs = [nextBin, 'dev'];
if (storesInSupabase()) {
  nextArgs.push('-H', '127.0.0.1');
  console.log('[SIMPRO] Data disimpan di Supabase tanpa login — aplikasi hanya bisa dibuka dari komputer ini.');
}
const frontendProc = spawn(process.execPath, nextArgs, {
  cwd: frontendDir,
  stdio: 'inherit',
});
children.push(frontendProc);

frontendProc.on('exit', (code) => {
  shutdown(code ?? 0);
});
