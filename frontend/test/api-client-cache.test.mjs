import test from 'node:test';
import assert from 'node:assert/strict';

test('apiRequest caches GETs, deduplicates concurrent calls, isolates by role, and invalidates on write', async () => {
  const storage = new Map();
  globalThis.window = {
    location: { hostname: 'localhost' },
    dispatchEvent: () => true,
  };
  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };

  let fetchCalls = 0;
  globalThis.fetch = async (url, init = {}) => {
    fetchCalls++;
    const callNo = fetchCalls;
    await new Promise((r) => setTimeout(r, 15));
    return {
      ok: true,
      status: init.method === 'POST' ? 201 : 200,
      statusText: 'OK',
      json: async () => ({ success: true, message: 'OK', data: [{ id: `pub-${callNo}`, url }] }),
    };
  };

  const { apiRequest, tokenStorage, invalidateApiCache } = await import('../src/lib/api/client.ts');
  invalidateApiCache();
  tokenStorage.setAccessToken('header.payload.sig-token-1234567890');
  tokenStorage.setTokenRole('MAHASISWA');

  // 1. Concurrent identical GETs share 1 in-flight HTTP request.
  const [a, b] = await Promise.all([
    apiRequest('/publications', { method: 'GET' }),
    apiRequest('/publications', { method: 'GET' }),
  ]);
  assert.equal(fetchCalls, 1, 'concurrent identical GETs should be deduplicated');
  assert.deepEqual(a.data, b.data);

  // 2. Subsequent GET within TTL hits cache (0 extra fetches) and returns immutable clone.
  a.data[0].id = 'mutated';
  const c = await apiRequest('/publications', { method: 'GET' });
  assert.equal(fetchCalls, 1, 'cached GET should not re-fetch');
  assert.equal(c.data[0].id, 'pub-1', 'cached value must be cloned immutably');

  // 3. Changing role immediately invalidates cache and fetches fresh data.
  tokenStorage.setTokenRole('DOSEN');
  const d = await apiRequest('/publications', { method: 'GET' });
  assert.equal(fetchCalls, 2, 'role switch must bypass/clear previous role cache');
  assert.equal(d.data[0].id, 'pub-2');

  // 4. Any POST/PUT/PATCH/DELETE immediately invalidates GET cache.
  await apiRequest('/publications', { method: 'POST', body: { judul: 'Baru' } });
  assert.equal(fetchCalls, 3);
  const e = await apiRequest('/publications', { method: 'GET' });
  assert.equal(fetchCalls, 4, 'GET after POST must fetch fresh data');
  assert.equal(e.data[0].id, 'pub-4');
});
