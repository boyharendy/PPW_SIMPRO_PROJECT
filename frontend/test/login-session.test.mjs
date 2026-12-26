import test from 'node:test';
import assert from 'node:assert/strict';
import { apiClient, ensureSessionToken, tokenStorage, SESSION_ENDED_EVENT } from '../src/lib/api/client.ts';

const storage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};
const jwt = (seconds) => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))}.s`;
const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, message: 'uji', data }), { status });

/** Siapkan peramban tiruan dengan sesi login dan jawaban server per alamat. */
function browser(routes) {
  const calls = [];
  const win = Object.assign(new EventTarget(), { location: { hostname: 'localhost' } });
  Object.assign(globalThis, { window: win, localStorage: storage(), sessionStorage: storage() });
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url).replace('/api/v1', '');
    calls.push({ path, auth: new Headers(options.headers).get('Authorization') });
    return routes[path](calls.filter((c) => c.path === path).length);
  };
  let ended = 0;
  win.addEventListener(SESSION_ENDED_EVENT, () => { ended += 1; });
  tokenStorage.setAccessToken(jwt(3600));
  tokenStorage.setRefreshToken('lama');
  tokenStorage.setTokenRole('DOSEN');
  tokenStorage.setLoginSession();
  return { calls, ended: () => ended };
}

test('Permintaan memakai sesi login tanpa meminta sesi lain', async () => {
  const { calls } = browser({ '/rps': () => reply(200, []) });
  await apiClient.get('/rps');
  assert.deepEqual(calls.map((c) => c.path), ['/rps']);
});

test('Token login yang habis diperpanjang lalu permintaan diulang', async () => {
  const fresh = jwt(3600);
  const { calls, ended } = browser({
    '/rps': (n) => (n === 1 ? reply(401) : reply(200, ['ada'])),
    '/auth/refresh': () => reply(200, { access_token: fresh, refresh_token: 'baru' }),
  });
  assert.deepEqual((await apiClient.get('/rps')).data, ['ada']);
  assert.equal(calls.at(-1).auth, `Bearer ${fresh}`);
  assert.equal(tokenStorage.getRefreshToken(), 'baru');
  assert.equal(tokenStorage.isLoginSession(), true);
  assert.equal(ended(), 0);

  tokenStorage.setAccessToken(jwt(5));
  assert.equal(await ensureSessionToken(), fresh, 'token yang hampir habis diperpanjang lebih dulu');
});

test('Perpanjangan yang ditolak mengakhiri sesi login; server sibuk tidak', async () => {
  const busy = browser({ '/rps': () => reply(401), '/auth/refresh': () => reply(503) });
  await assert.rejects(apiClient.get('/rps'));
  assert.equal(busy.ended(), 0);
  assert.equal(tokenStorage.isLoginSession(), true);

  const rejected = browser({ '/rps': () => reply(401), '/auth/refresh': () => reply(401) });
  await assert.rejects(apiClient.get('/rps'));
  assert.equal(rejected.ended(), 1);
  assert.equal(tokenStorage.isSignedOut(), true);
  assert.equal(tokenStorage.getAccessToken(), null);
  assert.deepEqual(rejected.calls.map((c) => c.path), ['/rps', '/auth/refresh']);
});

test('Sesi lama tanpa login ditutup begitu ditolak server', async () => {
  const { ended } = browser({ '/rps': () => reply(401) });
  tokenStorage.clearTokens();
  tokenStorage.setAccessToken(jwt(3600));
  await assert.rejects(apiClient.get('/rps'));
  assert.equal(ended(), 1);
  assert.equal(tokenStorage.isSignedOut(), true);
  assert.equal(tokenStorage.getAccessToken(), null);
});

test('Permintaan dengan token yang baru saja diganti diulang tanpa mengakhiri sesi', async () => {
  const fresh = `${jwt(3600)}-baru`;
  const { calls, ended } = browser({
    '/rps': (n) => {
      if (n > 1) return reply(200, []);
      tokenStorage.setAccessToken(fresh);
      return reply(401);
    },
  });
  await apiClient.get('/rps');
  assert.deepEqual(calls.map((c) => c.path), ['/rps', '/rps']);
  assert.equal(calls[1].auth, `Bearer ${fresh}`);
  assert.equal(ended(), 0);
});

test('Tanpa Simpan login, sesi berakhir setelah peramban ditutup', () => {
  browser({});
  globalThis.document = { cookie: '' };
  tokenStorage.setLoginSession(false);
  assert.equal(tokenStorage.isLoginSession(), true, 'tetap masuk selama peramban terbuka');
  document.cookie = '';
  assert.equal(tokenStorage.isLoginSession(), false, 'cookie hilang saat peramban ditutup');

  tokenStorage.setLoginSession(true);
  assert.equal(tokenStorage.isLoginSession(), true, 'Simpan login tetap masuk');
  delete globalThis.document;
});

test('Simpan login tidak pernah menulis kata sandi ke penyimpanan aplikasi', async () => {
  const { rememberLogin, forgetLogin, savedUsername } = await import('../src/lib/saved-login.ts');
  browser({});
  const written = [];
  const { setItem } = localStorage;
  localStorage.setItem = (k, v) => { written.push(`${k}=${v}`); setItem(k, v); };
  rememberLogin('budi', 'rahasia-uji');
  assert.equal(savedUsername(), 'budi');
  assert.equal(written.some((item) => item.includes('rahasia-uji')), false);
  forgetLogin();
  assert.equal(savedUsername(), '');
});
