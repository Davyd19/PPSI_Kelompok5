const { sequelize, models } = require('../models');
const { revokeAccountSessions } = require('../models/auth-session');
const audit = require('../utils/audit');
const fail = require('../utils/api-error');

const allowed = new Set(['ADMIN', 'KESISWAAN', 'KEPALA_SEKOLAH', 'GURU_BK']);
async function teacher(id, options = {}) {
  if (!/^[1-9]\d*$/.test(String(id))) throw fail(422, 'VALIDATION_ERROR', 'ID guru tidak valid.');
  const row = await models.guru.findByPk(id, options);
  if (!row) throw fail(404, 'NOT_FOUND', 'Akun guru tidak ditemukan.');
  return row;
}
exports.list = async (req, res) => {
  const row = await teacher(req.params.id);
  const grants = await models.role_grant.findAll({ where: { id_guru: row.id }, order: [['kode_peran', 'ASC']] });
  res.json({ data: grants.map(grant => grant.kode_peran) });
};
exports.save = async (req, res) => {
  const roles = req.body?.roles;
  if (!Array.isArray(roles) || roles.length > allowed.size || roles.some(role => !allowed.has(role)) || new Set(roles).size !== roles.length)
    throw fail(422, 'VALIDATION_ERROR', 'Daftar peran tambahan tidak valid.');
  const result = await sequelize.transaction(async transaction => {
    const row = await teacher(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const primary = await models.peran.findByPk(row.id_peran_utama, { transaction });
    if (roles.includes('GURU_BK') && !['GURU', 'GURU_BK'].includes(primary?.kode))
      throw fail(422, 'VALIDATION_ERROR', 'Guru BK hanya dapat ditambahkan pada akun Guru.');
    if (roles.includes(primary?.kode)) throw fail(422, 'VALIDATION_ERROR', 'Peran utama tidak perlu ditambahkan lagi.');
    const before = (await models.role_grant.findAll({ where: { id_guru: row.id }, transaction, lock: transaction.LOCK.UPDATE })).map(grant => grant.kode_peran).sort();
    const after = [...roles].sort();
    if (before.join(',') === after.join(',')) return after;
    await models.role_grant.destroy({ where: { id_guru: row.id }, transaction });
    if (after.length) await models.role_grant.bulkCreate(after.map(kode_peran => ({ id_guru: row.id, kode_peran })), { transaction });
    await revokeAccountSessions('guru', row.id, transaction);
    await audit(req, 'guru', row.id, { peran_tambahan: before.join(', ') }, { peran_tambahan: after.join(', ') }, 'UBAH_PERAN_TAMBAHAN', transaction);
    return after;
  });
  res.json({ data: result });
};
