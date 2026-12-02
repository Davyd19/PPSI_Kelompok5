import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry } from './fetch-with-retry.js';
const fast = { delays: [0, 0] };

test('temporary startup failure recovers on third read with options preserved', async () => {
  let calls = 0;
  const response = await fetchWithRetry('/data', { headers: { Authorization: 'Bearer test' } }, { ...fast, fetcher: async (_, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test');
    if (++calls < 3) throw new TypeError('network');
    return new Response('{}');
  } });
  assert.equal(response.status, 200);
  assert.equal(calls, 3);
});

test('repeated failure stops after two retries', async () => {
  let calls = 0;
  await assert.rejects(fetchWithRetry('/data', {}, { ...fast, fetcher: async () => { calls++; throw new TypeError('network'); } }), TypeError);
  assert.equal(calls, 3);
});

test('GET retries temporary gateway errors but not validation, auth or application errors', async () => {
  for (const status of [400, 401, 403, 404, 422, 500, 502, 503, 504]) {
    let calls = 0;
    const response = await fetchWithRetry('/data', {}, { ...fast, fetcher: async () => { calls++; return new Response('{}', { status }); } });
    assert.equal(response.status, status);
    assert.equal(calls, status >= 502 ? 3 : 1);
  }
});

test('POST PUT PATCH DELETE including login and refresh are never replayed', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    let calls = 0;
    await assert.rejects(fetchWithRetry('/auth/login', { method, body: '{}' }, { ...fast, fetcher: async () => { calls++; throw new TypeError('network'); } }));
    assert.equal(calls, 1);
    calls = 0;
    await fetchWithRetry('/data', { method }, { ...fast, fetcher: async () => { calls++; return new Response('{}', { status: 503 }); } });
    assert.equal(calls, 1);
  }
});

test('timeout is retried and an external signal keeps the per-attempt timeout', async () => {
  let calls = 0;
  await assert.rejects(fetchWithRetry('/data', { signal: new AbortController().signal }, {
    ...fast, timeout: 5,
    fetcher: (_, { signal }) => new Promise((resolve, reject) => {
      calls++;
      const timer = setTimeout(resolve, 1000);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    })
  }), { name: 'TimeoutError' });
  assert.equal(calls, 3);
});

test('navigation cancellation during retry wait stops further attempts', async () => {
  const controller = new AbortController();
  let calls = 0;
  const pending = fetchWithRetry('/data', { signal: controller.signal }, { delays: [1000, 1000], fetcher: async () => { calls++; setTimeout(() => controller.abort(), 5); throw new TypeError('network'); } });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('already canceled requests never start', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(fetchWithRetry('/data', { signal: controller.signal }, { fetcher: () => assert.fail('must not fetch') }), { name: 'AbortError' });
});
