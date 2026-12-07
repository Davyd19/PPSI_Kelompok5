'use strict';

const {
  assertPresentationTarget, readPrivatePassword, ensureOffline,
  connection, empty, database, models, sequelize
} = require('./demo-utils');
const { hashPassword } = require('../src/utils/security');

async function main() {
  const target = process.argv.find(arg => arg.startsWith('--database='))?.slice('--database='.length);
  assertPresentationTarget(target);
  await ensureOffline();
  const password = await readPrivatePassword('BOOTSTRAP_PASSWORD_FILE');
  const client = await connection();
  let locked = false;
  try {
    const [[row]] = await client.query('SELECT GET_LOCK(?, 0) AS acquired', [database.database + ':demo-seed']);
    if (row.acquired !== 1) throw Error('Pengisian database lain sedang berjalan.');
    locked = true;
    await empty();
    const hash = await hashPassword(password);
    await sequelize.transaction(async transaction => {
      for (const [kode, nama] of [['GURU','Guru'],['ADMIN','Admin'],['KESISWAAN','Kesiswaan'],['KEPALA_SEKOLAH','Kepala Sekolah'],['GURU_BK','Guru BK']]) {
        await models.peran.findOrCreate({ where: { kode }, defaults: { nama }, transaction });
      }
      const role = await models.peran.findOne({ where: { kode: 'ADMIN' }, transaction });
      const admin = await models.guru.create({
        nama: 'Administrator Sekolah', identitas_login: 'admin',
        hash_kata_sandi: hash, id_peran_utama: role.id, status_akun: 'AKTIF'
      }, { transaction });
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      await models.guru_peran.create({ id_guru: admin.id, id_peran: role.id, tanggal_mulai: today }, { transaction });
    });
    console.log('Akun Admin awal dibuat. Login: admin. Sandi tidak dicetak.');
  } finally {
    if (locked) await client.query('SELECT RELEASE_LOCK(?)', [database.database + ':demo-seed']);
    await client.end();
    await sequelize.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
