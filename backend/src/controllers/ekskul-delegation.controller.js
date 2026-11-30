const { models, sequelize } = require('../models');
const access = require('../utils/ekskul-delegation');
const audit = require('../utils/audit');
const fail = require('../utils/api-error');
const { id, string, invalid, missing } = require('./kesiswaan.controller').validation;
const send = (res, data, status = 200) => res.status(status).json({ data });
const conflict = message => fail(409, 'STATE_CONFLICT', message);
async function meetingForTeacher(req, t) {
  const row = await models.pertemuan.findByPk(id(req.params.id), access.options(t));
  if (!row) throw missing();
  await access.teacher(req, row.id_periode_ekstrakurikuler, t, false);
  return row;
}
async function finish(req, key, task, t) {
  if (!task || task.waktu_berakhir) throw conflict('Penugasan sudah berakhir atau tidak ditemukan.');
  const before = task.toJSON();
  await task.update({ waktu_berakhir: new Date() }, { transaction: t });
  await audit(req, key, task.id, before, task.toJSON(), 'AKHIRI_TUGAS_EKSKUL', t);
}
exports.meetingAssignments = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    const m = await meetingForTeacher(req, t);
    return access.taskRows('pj_pertemuan', { id_pertemuan_ekstrakurikuler: m.id }, t);
  });
  send(res, data);
};
exports.assignMeeting = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    const m = await meetingForTeacher(req, t);
    await access.period(m.id_periode_ekstrakurikuler, t);
    if (m.status_pertemuan !== 'TERJADWAL' || m.status_presensi === 'DITUTUP') throw conflict('Penugasan hanya untuk pertemuan yang belum selesai atau dibatalkan.');
    const { member } = await access.membership(req.body?.id_keanggotaan, m.id_periode_ekstrakurikuler, t, m.tanggal);
    const previous = await models.pj_pertemuan.findOne({ where: { id_pertemuan_ekstrakurikuler: m.id, waktu_berakhir: null }, ...access.options(t) });
    if (previous?.id_keanggotaan_ekstrakurikuler === member.id) throw conflict('Anggota ini sudah menjadi penanggung jawab pertemuan.');
    if (previous) await finish(req, 'pj_pertemuan', previous, t);
    const row = await models.pj_pertemuan.create({ id_pertemuan_ekstrakurikuler: m.id, id_keanggotaan_ekstrakurikuler: member.id, id_guru_pemberi: req.user.id, waktu_mulai: new Date() }, { transaction: t });
    await audit(req, 'pj_pertemuan', row.id, null, row.toJSON(), 'TUGASKAN_PJ_PERTEMUAN', t);
    return row;
  });
  send(res, data, 201);
};
exports.revokeMeeting = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    const m = await meetingForTeacher(req, t);
    const row = await models.pj_pertemuan.findOne({ where: { id: id(req.body?.id_penugasan), id_pertemuan_ekstrakurikuler: m.id }, transaction: t });
    await finish(req, 'pj_pertemuan', row, t);
    return row;
  });
  send(res, data);
};
exports.registrationAssignments = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    const period = await access.teacher(req, req.params.id, t, false);
    const members = await models.anggota.findAll({ where: { id_periode_ekstrakurikuler: period.id }, attributes: ['id'], transaction: t });
    return members.length ? access.taskRows('pengurus_pendaftaran', { id_keanggotaan_ekstrakurikuler: members.map(m => m.id) }, t) : [];
  });
  send(res, data);
};
exports.assignRegistration = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    const period = await access.teacher(req, req.params.id, t);
    const { member } = await access.membership(req.body?.id_keanggotaan, period.id, t);
    if (await models.pengurus_pendaftaran.count({ where: { id_keanggotaan_ekstrakurikuler: member.id, waktu_berakhir: null }, transaction: t })) throw conflict('Anggota sudah ditugaskan sebagai pengurus pendaftaran.');
    const row = await models.pengurus_pendaftaran.create({ id_keanggotaan_ekstrakurikuler: member.id, id_guru_pemberi: req.user.id, waktu_mulai: new Date() }, { transaction: t });
    await audit(req, 'pengurus_pendaftaran', row.id, null, row.toJSON(), 'TUGASKAN_PENGURUS_PENDAFTARAN', t);
    return row;
  });
  send(res, data, 201);
};
exports.revokeRegistration = async (req, res) => {
  const task = await models.pengurus_pendaftaran.findByPk(id(req.params.id));
  if (!task) throw missing();
  const member = await models.anggota.findByPk(task.id_keanggotaan_ekstrakurikuler);
  const data = await sequelize.transaction(async t => {
    await access.teacher(req, member.id_periode_ekstrakurikuler, t, false);
    const row = await models.pengurus_pendaftaran.findByPk(task.id, access.options(t));
    await finish(req, 'pengurus_pendaftaran', row, t); return row;
  });
  send(res, data);
};
exports.studentGuard = (req, res, next) => {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'siswa') throw access.denied();
  res.set('Cache-Control', 'no-store'); next();
};
const meetingPublic = m => Object.fromEntries(['id', 'id_periode_ekstrakurikuler', 'tanggal', 'jam_mulai', 'jam_selesai', 'lokasi', 'agenda', 'status_pertemuan', 'status_presensi'].map(k => [k, m[k]]));
async function context(periodId) {
  const p = await models.periode_ekskul.findByPk(periodId, { include: [
    { model: models.ekskul, as: 'ekstrakurikuler', attributes: ['nama'] },
    { model: models.tahun, as: 'tahun_ajaran', attributes: ['nama'] },
  ] });
  return { id: p.id, nama: p.ekstrakurikuler.nama, tahun_ajaran: p.tahun_ajaran.nama };
}
exports.studentTasks = async (req, res) => {
  const members = await models.anggota.findAll({ where: { id_siswa: req.user.id }, attributes: ['id'] });
  const pertemuan = [], pendaftaran = [];
  if (members.length) {
    const where = { ...access.activeTask(), id_keanggotaan_ekstrakurikuler: members.map(m => m.id) };
    for (const task of await models.pj_pertemuan.findAll({ where, order: [['id', 'DESC']] })) {
      try {
        const m = await access.studentMeeting(req, task.id_pertemuan_ekstrakurikuler);
        if (m.status_pertemuan === 'DIBATALKAN') continue;
        pertemuan.push({ id_penugasan: task.id, ...meetingPublic(m), ekskul: await context(m.id_periode_ekstrakurikuler) });
      } catch (e) { if (e.status !== 403) throw e; }
    }
    for (const task of await models.pengurus_pendaftaran.findAll({ where, order: [['id', 'DESC']] })) {
      const member = members.find(m => m.id === task.id_keanggotaan_ekstrakurikuler);
      const full = await models.anggota.findByPk(member.id);
      try { await access.studentRegistration(req, full.id_periode_ekstrakurikuler); pendaftaran.push({ id_penugasan: task.id, ekskul: await context(full.id_periode_ekstrakurikuler) }); }
      catch (e) { if (e.status !== 403) throw e; }
    }
  }
  send(res, { pertemuan, pendaftaran });
};
exports.studentRegistrations = async (req, res) => {
  const data = await sequelize.transaction(async t => {
    await access.studentRegistration(req, req.params.id, t);
    const rows = await models.pendaftaran.findAll({ where: { id_periode_ekstrakurikuler: id(req.params.id) }, transaction: t, order: [['id', 'DESC']],
      attributes: ['id', 'tanggal_daftar', 'status_keputusan'], include: [{ model: models.siswa, as: 'siswa', attributes: ['nama', 'nisn'] }] });
    const reviews = await access.reviews(rows.map(r => r.id), t);
    return rows.map(r => ({ ...r.toJSON(), tinjauan: reviews.filter(x => x.id_pendaftaran_ekstrakurikuler === r.id) }));
  });
  send(res, data);
};
exports.review = async (req, res) => {
  const recommendation = req.body?.rekomendasi;
  if (!['TERIMA', 'TOLAK'].includes(recommendation)) throw invalid('Pilih rekomendasi Terima atau Tolak.');
  const note = string(req.body?.catatan, 'Catatan pemeriksaan', 2000);
  const data = await sequelize.transaction(async t => {
    const reg = await models.pendaftaran.findByPk(id(req.params.id), access.options(t));
    if (!reg) throw missing();
    const task = await access.studentRegistration(req, reg.id_periode_ekstrakurikuler, t);
    if (reg.id_siswa === req.user.id) throw access.denied();
    if (reg.status_keputusan !== 'MENUNGGU') throw conflict('Pendaftaran sudah diputuskan oleh guru.');
    const row = await models.tinjauan_pendaftaran.create({ id_pendaftaran_ekstrakurikuler: reg.id, id_pengurus_pendaftaran: task.id, waktu: new Date(), rekomendasi: recommendation, catatan: note }, { transaction: t });
    await audit(req, 'tinjauan_pendaftaran', row.id, null, row.toJSON(), 'TINJAU_PENDAFTARAN_EKSKUL', t);
    return row;
  });
  send(res, data, 201);
};
Object.assign(exports, { studentAttendance: require('../utils/ekskul-attendance')(access.studentMeeting) });
