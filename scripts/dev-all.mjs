import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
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

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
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
if (backendBusy) {
  console.log('[SIMPRO] Backend Go sudah aktif pada port 8080 — melanjutkan langsung ke Frontend.');
} else {
  const backendProc = spawn(process.execPath, [path.join(rootDir, 'backend', 'dev.mjs')], {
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
const frontendProc = spawn(process.execPath, [nextBin, 'dev'], {
  cwd: frontendDir,
  stdio: 'inherit',
});
children.push(frontendProc);

frontendProc.on('exit', (code) => {
  shutdown(code ?? 0);
});
