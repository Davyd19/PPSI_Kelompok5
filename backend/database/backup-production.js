'use strict';

const { database, backup, sequelize } = require('./demo-utils');
const { nodeEnv } = require('../src/config/env');

async function main() {
  const target = process.argv.find(arg => arg.startsWith('--database='))?.slice('--database='.length);
  if (nodeEnv !== 'production' || !target || target !== database.database) {
    throw Error('Backup produksi memerlukan NODE_ENV=production dan --database=' + database.database + '.');
  }
  const folder = await backup();
  console.log('Cadangan database dan berkas tersimpan di: ' + folder);
  console.log('Salin folder cadangan ke lokasi di luar EC2 sebelum reset atau penghapusan instance.');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());
