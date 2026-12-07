const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const database = require('../src/config/database');

let server, base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(() => new Promise(resolve => server.close(resolve)));

test('health reports a successful database check without simulation metadata', async () => {
  const original = database.authenticate;
  database.authenticate = async () => {};
  try {
    const response = await fetch(base + '/health');
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { status: 'ok', database: 'connected' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    database.authenticate = original;
  }
});

test('health returns 503 when MySQL is unavailable', async () => {
  const original = database.authenticate;
  database.authenticate = async () => { throw Error('private connection detail'); };
  try {
    const response = await fetch(base + '/health');
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.match(body, /disconnected/);
    assert.doesNotMatch(body, /private connection detail/);
  } finally {
    database.authenticate = original;
  }
});

test('old prototype routes are absent', async () => {
  for (const path of ['/demo/profiles', '/demo/dashboard?role=admin']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404);
  }
});

test('unknown route, malformed JSON, and CORS have safe errors', async () => {
  assert.equal((await fetch(base + '/missing')).status, 404);
  assert.equal((await fetch(base + '/missing', { headers: { Origin: 'https://untrusted.example' } })).status, 403);
  const allowed = await fetch(base + '/missing', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const bad = await fetch(base + '/missing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, 'INVALID_JSON');
});
