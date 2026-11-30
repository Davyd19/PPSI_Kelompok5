const { Op } = require('sequelize');
const { models, sequelize } = require('../models');
const agenda = require('../utils/ekskul-agenda');
const { today } = require('./auth.controller');
const { id, invalid, missing } = require('./kesiswaan.controller').validation;
function paging(req) {
  const page = id(req.query.page || 1), limit = id(req.query.limit || 10);
  if (limit > 100) throw invalid('Batas pagination maksimal 100.');
  const q = String(req.query.q || '').trim();
  if (q.length > 100) throw invalid('Pencarian maksimal 100 karakter.');
  return { page, limit, q };
}
const like = q => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
const respond = (res, rows, total, page, limit) => res.json({ data: rows, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } });
exports.meetings = async (req, res) => {
  const { row } = await agenda.period(req.params.id);
  const { page, limit, q } = paging(req);
  const result = await models.pertemuan.findAndCountAll({ where: { id_periode_ekstrakurikuler: row.id,
    ...(q ? { [Op.or]: ['agenda', 'lokasi'].map(k => ({ [k]: { [Op.like]: like(q) } })) } : {}) },
    attributes: ['id', 'id_periode_ekstrakurikuler', 'tanggal', 'jam_mulai', 'jam_selesai', 'lokasi', 'agenda', 'status_pertemuan', 'status_presensi', 'alasan_batal'],
    order: [['tanggal', 'DESC'], ['jam_mulai', 'DESC'], ['id', 'DESC']], limit, offset: (page - 1) * limit });
  const ids = result.rows.map(r => r.id);
  const counts = ids.length ? await models.presensi_ekskul.findAll({
    attributes: ['id_pertemuan_ekstrakurikuler', [sequelize.fn('COUNT', sequelize.col('id')), 'jumlah']],
    where: { id_pertemuan_ekstrakurikuler: ids }, group: ['id_pertemuan_ekstrakurikuler'], raw: true,
  }) : [];
  const responsibles = await require('../utils/ekskul-delegation').meetingResponsibles(ids);
  const rows = result.rows.map(row => {
    const tercatat = Number(counts.find(c => c.id_pertemuan_ekstrakurikuler === row.id)?.jumlah || 0);
    return { ...row.toJSON(), penanggung_jawab: responsibles.get(row.id) || null, tercatat, dapat_diubah: row.status_pertemuan === 'TERJADWAL' && row.status_presensi === 'BELUM_DIBUKA' && tercatat === 0 };
  });
  respond(res, rows, result.count, page, limit);
};
exports.createMeeting = async (req, res) => res.status(201).json({ data: await agenda.create(req, req.params.id) });
async function change(req, fn) {
  return sequelize.transaction(async t => {
    const row = await models.pertemuan.findByPk(id(req.params.id), { transaction: t, lock: t.LOCK.UPDATE });
    if (!row) throw missing();
    return fn(req, row, t);
  });
}
exports.updateMeeting = async (req, res) => res.json({ data: await change(req, agenda.update) });
exports.cancelMeeting = async (req, res) => res.json({ data: await change(req, agenda.cancel) });
exports.members = async (req, res) => {
  const { row } = await agenda.period(req.params.id);
  const { page, limit, q } = paging(req);
  const result = await models.anggota.findAndCountAll({ where: { id_periode_ekstrakurikuler: row.id },
    include: [{ model: models.siswa, as: 'siswa', attributes: ['id', 'nama', 'nisn'],
      ...(q ? { where: { [Op.or]: ['nama', 'nisn'].map(k => ({ [k]: { [Op.like]: like(q) } })) } } : {}) }],
    order: [['id', 'DESC']], limit, offset: (page - 1) * limit });
  const ids = result.rows.map(r => r.id);
  const periods = ids.length ? await models.masa.findAll({ where: { id_keanggotaan_ekstrakurikuler: ids },
    attributes: ['id', 'id_keanggotaan_ekstrakurikuler', 'tanggal_mulai', 'tanggal_selesai', 'alasan_berakhir'], order: [['tanggal_mulai', 'DESC'], ['id', 'DESC']] }) : [];
  const day = today();
  const rows = result.rows.map(r => {
    const masa = periods.filter(m => m.id_keanggotaan_ekstrakurikuler === r.id);
    return { id: r.id, siswa: r.siswa, masa, status: masa.some(m => m.tanggal_mulai <= day && (!m.tanggal_selesai || m.tanggal_selesai >= day)) ? 'AKTIF' : 'NONAKTIF' };
  });
  respond(res, rows, result.count, page, limit);
};
