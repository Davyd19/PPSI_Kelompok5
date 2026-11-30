const { models, sequelize } = require('../models');
const fail = require('./api-error');
const audit = require('./audit');
const { id, date, string, invalid, missing } = require('../controllers/kesiswaan.controller').validation;
const fields = ['tanggal', 'jam_mulai', 'jam_selesai', 'lokasi', 'agenda'];
function time(value, label) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) throw invalid(label + ' tidak valid.');
  return value.length === 5 ? value + ':00' : value;
}
function meetingData(body, year, previous = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !fields.includes(k))) throw invalid('Atribut agenda tidak dapat diubah.');
  const b = { ...previous, ...body };
  const data = { tanggal: date(b.tanggal, 'Tanggal'), jam_mulai: time(b.jam_mulai, 'Jam mulai'),
    jam_selesai: time(b.jam_selesai, 'Jam selesai'), lokasi: string(b.lokasi, 'Lokasi', 191), agenda: string(b.agenda, 'Agenda', 191, true) };
  if (data.jam_selesai <= data.jam_mulai) throw invalid('Jam selesai harus setelah jam mulai.');
  if (data.tanggal < year.tanggal_mulai || data.tanggal > year.tanggal_selesai) throw invalid('Tanggal pertemuan harus berada dalam tahun ajaran periode ekskul.');
  return data;
}
async function period(value, t) {
  const row = await models.periode_ekskul.findByPk(id(value), { transaction: t, ...(t ? { lock: t.LOCK.UPDATE } : {}) });
  if (!row) throw missing();
  const year = await models.tahun.findByPk(row.id_tahun_ajaran, { transaction: t });
  return { row, year };
}
async function editable(row, t) {
  if (row.status_pertemuan !== 'TERJADWAL' || row.status_presensi !== 'BELUM_DIBUKA'
      || await models.presensi_ekskul.count({ where: { id_pertemuan_ekstrakurikuler: row.id }, transaction: t })) {
    throw fail(409, 'STATE_CONFLICT', 'Agenda yang telah berjalan, dibatalkan, atau memiliki presensi tidak dapat diubah maupun dibatalkan.');
  }
}
async function create(req, value) {
  return sequelize.transaction(async t => {
    const { row, year } = await period(value, t);
    const saved = await models.pertemuan.create({ ...meetingData(req.body, year), id_periode_ekstrakurikuler: row.id,
      status_pertemuan: 'TERJADWAL', status_presensi: 'BELUM_DIBUKA' }, { transaction: t });
    await audit(req, 'pertemuan', saved.id, null, saved.toJSON(), 'TAMBAH_PERTEMUAN', t);
    return saved;
  });
}
async function update(req, row, t) {
  await editable(row, t);
  const year = await models.tahun.findByPk((await models.periode_ekskul.findByPk(row.id_periode_ekstrakurikuler, { transaction: t })).id_tahun_ajaran, { transaction: t });
  const before = row.toJSON();
  await row.update(meetingData(req.body, year, before), { transaction: t });
  await audit(req, 'pertemuan', row.id, before, row.toJSON(), 'UBAH_PERTEMUAN', t);
  return row;
}
async function cancel(req, row, t) {
  const reason = string(req.body?.alasan_batal, 'Alasan pembatalan', 191);
  await editable(row, t);
  const before = row.toJSON();
  await row.update({ status_pertemuan: 'DIBATALKAN', alasan_batal: reason }, { transaction: t });
  await audit(req, 'pertemuan', row.id, before, row.toJSON(), 'BATALKAN_PERTEMUAN', t);
  return row;
}
module.exports = { meetingData, period, create, update, cancel };
