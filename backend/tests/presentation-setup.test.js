'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { readPrivatePassword, sequelize } = require('../database/demo-utils');

after(() => sequelize.close());

function checkTarget(target, host = '127.0.0.1') {
  return spawnSync(process.execPath, ['-e', `require('./database/demo-utils').assertPresentationTarget(${JSON.stringify(target)})`], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production', DB_NAME: 'sim_kesiswaan', DB_HOST: host, DB_USER: 'sim_kesiswaan', DB_PASSWORD: 'private-test-value' }
  });
}

test('presentation target requires production, local MySQL, and the exact database name', () => {
  assert.equal(checkTarget('sim_kesiswaan').status, 0);
  assert.notEqual(checkTarget('db_ppsi').status, 0);
  assert.notEqual(checkTarget('sim_kesiswaan', 'remote.example').status, 0);
});

test('presentation password comes from a private file outside the repository', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sim-presentation-'));
  const file = path.join(folder, 'password');
  const old = process.env.PRESENTATION_PASSWORD_FILE;
  try {
    await fs.writeFile(file, 'A-random-password-for-private-presentation', { mode: 0o600 });
    process.env.PRESENTATION_PASSWORD_FILE = file;
    assert.equal(await readPrivatePassword('PRESENTATION_PASSWORD_FILE'), 'A-random-password-for-private-presentation');
    await fs.writeFile(file, 'Sekolah2026!', { mode: 0o600 });
    await assert.rejects(readPrivatePassword('PRESENTATION_PASSWORD_FILE'), /unik/);
  } finally {
    if (old === undefined) delete process.env.PRESENTATION_PASSWORD_FILE;
    else process.env.PRESENTATION_PASSWORD_FILE = old;
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test('production server configuration rejects default exposure and weak credentials', () => {
  const script = "require('./src/config/env').assertServerEnvironment()";
  const base = { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', DB_HOST: '127.0.0.1', DB_USER: 'sim_kesiswaan', DB_PASSWORD: 'private-test-value', AUTH_SECRET: 'x'.repeat(48), CORS_ORIGINS: 'https://sekolah.example' };
  const run = env => spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), env, encoding: 'utf8' });
  assert.equal(run(base).status, 0);
  assert.notEqual(run({ ...base, HOST: '0.0.0.0' }).status, 0);
  assert.notEqual(run({ ...base, DB_USER: 'root' }).status, 0);
  assert.notEqual(run({ ...base, CORS_ORIGINS: 'http://localhost:5173' }).status, 0);
});
