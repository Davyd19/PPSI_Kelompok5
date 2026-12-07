'use strict';

const {
  assertPresentationTarget, readPrivatePassword, ensureOffline,
  connection, database, sequelize
} = require('./demo-utils');
const { seed } = require('./seed-demo');

async function main() {
  const target = process.argv.find(arg => arg.startsWith('--database='))?.slice('--database='.length);
  assertPresentationTarget(target);
  await ensureOffline();
  const password = await readPrivatePassword('PRESENTATION_PASSWORD_FILE');
  const client = await connection();
  let locked = false;
  try {
    const [[row]] = await client.query('SELECT GET_LOCK(?, 0) AS acquired', [database.database + ':demo-seed']);
    if (row.acquired !== 1) throw Error('Pengisian database lain sedang berjalan.');
    locked = true;
    await seed({ presentation: true, password });
    console.log('Pengisian presentasi selesai. Sandi tidak disimpan di daftar akun.');
  } finally {
    if (locked) await client.query('SELECT RELEASE_LOCK(?)', [database.database + ':demo-seed']);
    await client.end();
    await sequelize.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
