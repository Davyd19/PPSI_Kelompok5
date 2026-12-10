const { Op } = require('sequelize');
const { sequelize, models } = require('../models');
const { clean, validate } = require('../validators/admin.validation');
const audit = require('../utils/audit');
const fail = require('../utils/api-error');

function input(req) {
  const ids = req.body?.student_ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => !Number.isSafeInteger(Number(id)) || Number(id) < 1) || new Set(ids.map(Number)).size !== ids.length)
    throw fail(422, 'VALIDATION_ERROR', 'Pilih 1–200 siswa tanpa duplikat.');
  const start = req.body?.tanggal_mulai;
  if (typeof start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(Date.parse(start)) || new Date(start).toISOString().slice(0, 10) !== start)
    throw fail(422, 'VALIDATION_ERROR', 'Tanggal mulai tidak valid.');
  return { ids: ids.map(Number).sort((a, b) => a - b), start };
}
async function inspect(classId, ids, start, transaction, lock = false) {
  const classroom = await models.kelas.findByPk(classId, { transaction });
  if (!classroom) throw fail(404, 'NOT_FOUND', 'Kelas tidak ditemukan.');
  const year = await models.tahun.findByPk(classroom.id_tahun_ajaran, { transaction });
  if (classroom.status !== 'AKTIF' || start < year.tanggal_mulai || start > year.tanggal_selesai)
    throw fail(422, 'VALIDATION_ERROR', 'Tanggal harus berada pada tahun ajaran kelas aktif.');
  const rows = [];
  for (const id of ids) {
    const student = await models.siswa.findByPk(id, { transaction, ...(lock ? { lock: transaction.LOCK.UPDATE } : {}) });
    if (!student) { rows.push({ id, status: 'MISSING', note: 'Siswa tidak ditemukan.' }); continue; }
    if (student.status_siswa !== 'AKTIF' || student.status_akun !== 'AKTIF') { rows.push({ id, name: student.nama, status: 'INACTIVE', note: 'Siswa tidak aktif.' }); continue; }
    const existing = await models.riwayat_kelas.findOne({ where: { id_siswa: id, tanggal_mulai: { [Op.lte]: year.tanggal_selesai }, [Op.or]: [{ tanggal_selesai: null }, { tanggal_selesai: { [Op.gte]: start } }] }, order: [['tanggal_mulai', 'DESC']], transaction });
    rows.push({ id, name: student.nama, nisn: student.nisn, status: existing ? existing.id_kelas === classroom.id ? 'SAME' : 'CONFLICT' : 'NEW', note: existing ? existing.id_kelas === classroom.id ? 'Sudah tercatat di kelas ini.' : 'Masih memiliki riwayat kelas yang bertumpuk. Akhiri/pindahkan secara manual.' : 'Siap ditambahkan.' });
  }
  return rows;
}
exports.preview = async (req, res) => {
  const { ids, start } = input(req);
  const rows = await inspect(req.params.id, ids, start);
  res.json({ data: rows });
};
exports.commit = async (req, res) => {
  const { ids, start } = input(req);
  const result = await sequelize.transaction(async transaction => {
    const rows = await inspect(req.params.id, ids, start, transaction, true);
    if (rows.some(row => row.status !== 'NEW')) throw fail(409, 'STATE_CONFLICT', 'Daftar kelas berubah atau berisi konflik. Periksa ulang pratinjau.');
    for (const row of rows) {
      const data = clean('riwayat_kelas', { id_siswa: row.id, id_kelas: Number(req.params.id), tanggal_mulai: start, tanggal_selesai: null }, true);
      await validate('riwayat_kelas', data, null, transaction);
      const created = await models.riwayat_kelas.create(data, { transaction });
      await audit(req, 'riwayat_kelas', created.id, null, created.toJSON(), 'TAMBAH_ANGGOTA_KELAS', transaction);
    }
    return rows.length;
  });
  res.status(201).json({ data: { created: result } });
};
