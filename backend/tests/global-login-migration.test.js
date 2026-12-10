const { test } = require('node:test');
const assert = require('node:assert/strict');
const migration = require('../database/migrations/20261210000200-global-login-identity');

test('global login migration stops before schema changes when usernames collide', async () => {
  let created = false;
  const q = { sequelize: { query: async () => [[{login:'akun.sama',total:2}]] },
    createTable: async () => { created = true; } };
  await assert.rejects(migration.up(q, {}), /akun\.sama/);
  assert.equal(created, false);
});
