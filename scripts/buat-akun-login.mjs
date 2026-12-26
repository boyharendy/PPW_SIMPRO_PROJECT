// Membuat akun login Supabase Auth, termasuk profil orang baru, atau mengganti kata sandinya.
// Jalankan dari root proyek: npm run akun:login
// Akun login selalu memakai ID yang sama dengan profilnya.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const envPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../backend/.env');
const env = { ...process.env };
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (match && env[match[1]] === undefined) env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}
const url = (env.SUPABASE_URL || '').replace(/\/$/, '');
const key = env.SUPABASE_SERVICE_ROLE_KEY || '';

async function supabase(method, route, body) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('ey')) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(url + route, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.msg || json?.message || `Supabase menjawab ${res.status}`);
  return json;
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
let muted = false;
const write = rl._writeToOutput?.bind(rl);
if (write) rl._writeToOutput = (text) => { if (!muted) write(text); };

async function ask(question, hidden = false) {
  // Lewat prompt readline, supaya pertanyaannya ditulis ulang saat ukuran terminal berubah.
  if (process.stdin.isTTY) {
    rl.setPrompt(question);
    rl.prompt();
  } else {
    process.stdout.write(question);
  }
  muted = hidden;
  const { value } = await lines.next();
  muted = false;
  if (hidden) process.stdout.write('\n');
  return value ?? '';
}

// Username disimpan sebagai alamat login Supabase Auth. Samakan domainnya dengan backend/internal/identity/account.go.
const LOGIN_DOMAIN = '@akun.simpro.invalid';
const usernameOf = (email = '') => (email.endsWith(LOGIN_DOMAIN) ? email.slice(0, -LOGIN_DOMAIN.length) : '');

function checkUsername(username, taken) {
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) {
    throw new Error('Username harus 3 sampai 30 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.');
  }
  if (taken.has(username)) throw new Error(`Username ${username} sudah dipakai.`);
  return username;
}

const KINDS = {
  1: { label: 'Admin Prodi', number: 'NIP', tipe_pengguna: 'TENDIK', tipe_akun: 'admin_prodi', role: 'ADMIN_PRODI' },
  2: { label: 'Dosen', number: 'NIP/NIDN', tipe_pengguna: 'DOSEN', tipe_akun: 'dosen', role: 'DOSEN' },
  3: { label: 'Mahasiswa', number: 'NIM', tipe_pengguna: 'MAHASISWA', tipe_akun: 'mahasiswa', role: 'MAHASISWA' },
};

async function askPassword() {
  const password = await ask('Kata sandi baru (minimal 8 karakter, tidak terlihat saat diketik): ', true);
  if ([...password].length < 8 || Buffer.byteLength(password) > 72) throw new Error('Kata sandi harus 8 sampai 72 karakter.');
  if ((await ask('Ulangi kata sandi: ', true)) !== password) throw new Error('Kedua kata sandi tidak sama.');
  return password;
}

async function createLogin(id, username, password) {
  const created = await supabase('POST', '/auth/v1/admin/users', { id, email: username + LOGIN_DOMAIN, password, email_confirm: true });
  if (created?.id === id) return;
  if (created?.id) await supabase('DELETE', `/auth/v1/admin/users/${created.id}`).catch(() => undefined);
  throw new Error('Supabase memberi ID yang berbeda dari profil, jadi akun loginnya dibatalkan.');
}

async function createPerson(username, profiles) {
  console.log(`\nUsername ${username} belum terdaftar. Buat akun baru sebagai:`);
  for (const [key, k] of Object.entries(KINDS)) console.log(`  ${key}. ${k.label}`);
  const kind = KINDS[(await ask('Pilih 1, 2, atau 3 (kosongkan untuk batal): ')).trim()];
  if (!kind) return console.log('Dibatalkan. Tidak ada yang berubah.');
  const nama = (await ask('Nama lengkap: ')).trim();
  if (!nama) throw new Error('Nama lengkap wajib diisi.');
  const nomor = (await ask(`${kind.number}: `)).trim();
  if (!nomor) throw new Error(`${kind.number} wajib diisi.`);
  const email = (await ask('Email: ')).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Format email tidak benar.');
  if (profiles.some((p) => p.email.toLowerCase() === email)) throw new Error(`Email ${email} sudah terdaftar. Ketik emailnya di pertanyaan pertama untuk membuatkan loginnya.`);
  const password = await askPassword();
  const answer = await ask(`Buat akun ${kind.label} untuk ${nama} dengan username ${username}? Username tidak bisa diubah lagi. (y/t) `);
  if (answer.trim().toLowerCase() !== 'y') return console.log('Dibatalkan. Tidak ada yang berubah.');

  const id = randomUUID();
  await supabase('POST', '/rest/v1/profiles', {
    id, email, nama_lengkap: nama, nomor_induk: nomor, tipe_pengguna: kind.tipe_pengguna, tipe_akun: kind.tipe_akun, is_active: true,
  });
  try {
    await supabase('POST', '/rest/v1/user_roles', { user_id: id, role: kind.role });
    await createLogin(id, username, password);
  } catch (err) {
    // Profil setengah jadi tidak boleh tertinggal; perannya ikut terhapus bersama profil.
    await supabase('DELETE', `/rest/v1/profiles?id=eq.${id}`).catch(() => console.error(`Profil ${email} belum terhapus. Hapus lewat Supabase sebelum mencoba lagi.`));
    throw err;
  }
  console.log(`Akun ${kind.label} sudah dibuat. Silakan masuk dengan username ${username}.`);
}

async function main() {
  if (!url || !key) throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diisi di backend/.env.');
  const [profiles, roles, { users }] = await Promise.all([
    supabase('GET', '/rest/v1/profiles?select=id,nama_lengkap,email,is_active&order=nama_lengkap'),
    supabase('GET', '/rest/v1/user_roles?select=user_id'),
    supabase('GET', '/auth/v1/admin/users?per_page=1000'),
  ]);
  const logins = new Map(users.map((u) => [u.id, usernameOf(u.email)]));
  const taken = new Set([...logins.values()].filter(Boolean));
  const withRole = new Set(roles.map((r) => r.user_id));
  console.log('\nAkun di Supabase bersama:');
  for (const p of profiles) console.log(`  [${logins.has(p.id) ? logins.get(p.id) || 'belum punya username' : 'belum punya login'}] ${p.email} - ${p.nama_lengkap}`);
  console.log('');

  const input = (await ask('Username (ketik username baru untuk membuat akun baru, atau email dari daftar di atas): ')).trim().toLowerCase();
  if (!input) return console.log('Dibatalkan. Tidak ada yang berubah.');
  const byEmail = input.includes('@');
  const profile = profiles.find((p) => (byEmail ? p.email.toLowerCase() === input : logins.get(p.id) === input));
  if (!profile && byEmail) throw new Error('Email itu tidak ada pada daftar. Untuk membuat akun baru, ketik usernamenya.');
  if (!profile) return createPerson(checkUsername(input, taken), profiles);
  if (!profile.is_active || !withRole.has(profile.id)) throw new Error('Akun ini nonaktif atau belum punya peran, jadi belum bisa masuk. Tetapkan perannya dulu.');

  const current = logins.get(profile.id);
  const username = current || checkUsername((await ask(`Username untuk ${profile.nama_lengkap} (tidak bisa diubah lagi): `)).trim().toLowerCase(), taken);
  const password = await askPassword();
  if (!logins.has(profile.id)) {
    await createLogin(profile.id, username, password);
    return console.log(`Akun login ${username} sudah dibuat. Silakan masuk lewat halaman login.`);
  }
  const answer = await ask(`Ganti kata sandi ${username}? (y/t) `);
  if (answer.trim().toLowerCase() !== 'y') return console.log('Dibatalkan. Tidak ada yang berubah.');
  await supabase('PUT', `/auth/v1/admin/users/${profile.id}`, { password, ...(current ? {} : { email: username + LOGIN_DOMAIN, email_confirm: true }) });
  console.log(`Kata sandi ${username} sudah diganti.`);
}

main()
  .catch((err) => {
    console.error(`\nGagal: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
