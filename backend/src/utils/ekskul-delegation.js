const { Op } = require('sequelize');
const { models } = require('../models');
const { today } = require('../controllers/auth.controller');
const fail = require('./api-error');
const { id, missing } = require('../controllers/kesiswaan.controller').validation;
const denied = () => fail(403, 'DELEGATION_REQUIRED', 'Tugas tidak tersedia atau kewenangan pengelolaan sudah berakhir.');
const options = t => ({ transaction: t, ...(t ? { lock: t.LOCK.UPDATE } : {}) });
const activeTask = () => ({ waktu_berakhir: null, waktu_mulai: { [Op.lte]: new Date() } });
async function periodContext(periodId, t) {
  const row = await models.periode_ekskul.findByPk(id(periodId), options(t));
  if (!row) throw missing();
  const club = await models.ekskul.findByPk(row.id_ekstrakurikuler, options(t));
  return { row, active: row.status_kegiatan === 'AKTIF' && club?.status === 'AKTIF' };
}
async function period(periodId, t, active = true) {
  const context = await periodContext(periodId, t);
  if (active && !context.active) throw denied();
  const { row } = context;
  return row;
}
async function teacher(req, periodId, t, active = true) {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'guru' || !['GURU', 'GURU_BK'].includes(req.user.primary_role)) throw denied();
  const row = await period(periodId, t, active);
  const account = await models.guru.findByPk(req.user.id, options(t));
  const role = account && await models.peran.findByPk(account.id_peran_utama, { transaction: t });
  if (!account || account.status_akun !== 'AKTIF' || !['GURU', 'GURU_BK'].includes(role?.kode)) throw denied();
  const day = today();
  if (!await models.pembina.findOne({ where: { id_guru: req.user.id, id_periode_ekstrakurikuler: row.id,
    tanggal_mulai: { [Op.lte]: day }, [Op.or]: [{ tanggal_selesai: null }, { tanggal_selesai: { [Op.gte]: day } }] }, ...options(t) })) throw denied();
  return row;
}
async function membership(memberId, periodId, t, meetingDate = today()) {
  const member = await models.anggota.findByPk(id(memberId), options(t));
  if (!member || member.id_periode_ekstrakurikuler !== periodId) throw denied();
  const student = await models.siswa.findByPk(member.id_siswa, { transaction: t, attributes: ['id', 'nama', 'nisn', 'status_siswa', 'status_akun'] });
  if (!student || student.status_siswa !== 'AKTIF' || student.status_akun !== 'AKTIF') throw denied();
  const spans = await models.masa.findAll({ where: { id_keanggotaan_ekstrakurikuler: member.id }, ...options(t) });
  const now = today();
  // An explicit end-membership action ends access immediately, even though historical dates are inclusive.
  const current = spans.some(m => m.tanggal_mulai <= now && (!m.tanggal_selesai || m.tanggal_selesai > now || m.tanggal_selesai === now && !m.alasan_berakhir));
  const scheduled = spans.some(m => m.tanggal_mulai <= meetingDate && (!m.tanggal_selesai || m.tanggal_selesai >= meetingDate));
  if (!current || !scheduled) throw denied();
  return { member, student };
}
async function studentMeeting(req, meetingId, t) {
  const meeting = await models.pertemuan.findByPk(id(meetingId), options(t));
  if (!meeting) throw missing();
  await period(meeting.id_periode_ekstrakurikuler, t);
  const task = await models.pj_pertemuan.findOne({ where: { ...activeTask(), id_pertemuan_ekstrakurikuler: meeting.id }, transaction: t });
  if (!task) throw denied();
  const { member } = await membership(task.id_keanggotaan_ekstrakurikuler, meeting.id_periode_ekstrakurikuler, t, meeting.tanggal);
  if (member.id_siswa !== req.user.id) throw denied();
  if (t && !await models.pj_pertemuan.findOne({ where: { id: task.id, ...activeTask() }, ...options(t) })) throw denied();
  return meeting;
}
async function studentRegistration(req, periodId, t) {
  const row = await period(periodId, t);
  const member = await models.anggota.findOne({ where: { id_siswa: req.user.id, id_periode_ekstrakurikuler: row.id }, transaction: t });
  if (!member) throw denied();
  await membership(member.id, row.id, t);
  const task = await models.pengurus_pendaftaran.findOne({ where: { ...activeTask(), id_keanggotaan_ekstrakurikuler: member.id }, ...options(t) });
  if (!task) throw denied();
  return task;
}
async function taskRows(key, where, t) {
  return models[key].findAll({ where, transaction: t, order: [['id', 'DESC']], include: [
    { model: models.anggota, as: 'keanggotaan_ekstrakurikuler', attributes: ['id', 'id_siswa', 'id_periode_ekstrakurikuler'], include: [{ model: models.siswa, as: 'siswa', attributes: ['id', 'nama', 'nisn'] }] },
    { model: models.guru, as: 'guru_pemberi', attributes: ['id', 'nama'] },
  ] });
}
async function reviews(registrationIds, t) {
  if (!registrationIds.length) return [];
  const rows = await models.tinjauan_pendaftaran.findAll({ where: { id_pendaftaran_ekstrakurikuler: registrationIds }, transaction: t, order: [['id', 'DESC']], include: [
    { model: models.pengurus_pendaftaran, as: 'pengurus_pendaftaran', attributes: ['id'], include: [
      { model: models.anggota, as: 'keanggotaan_ekstrakurikuler', attributes: ['id'], include: [{ model: models.siswa, as: 'siswa', attributes: ['id', 'nama'] }] },
    ] },
  ] });
  return rows.map(r => ({ id: r.id, id_pendaftaran_ekstrakurikuler: r.id_pendaftaran_ekstrakurikuler, waktu: r.waktu, rekomendasi: r.rekomendasi, catatan: r.catatan,
    pemeriksa: r.pengurus_pendaftaran.keanggotaan_ekstrakurikuler.siswa.nama }));
}
async function meetingResponsibles(ids) {
  if (!ids.length) return new Map();
  const rows = await models.pj_pertemuan.findAll({ where: { ...activeTask(), id_pertemuan_ekstrakurikuler: ids }, include: [
    { model: models.anggota, as: 'keanggotaan_ekstrakurikuler', attributes: ['id', 'id_siswa', 'id_periode_ekstrakurikuler'], include: [{ model: models.siswa, as: 'siswa', attributes: ['id', 'nama'] }] },
    { model: models.pertemuan, as: 'pertemuan_ekstrakurikuler', attributes: ['tanggal'] },
  ] });
  const result = new Map();
  for (const row of rows) {
    const m = row.keanggotaan_ekstrakurikuler;
    let berlaku = true;
    try { await membership(m.id, m.id_periode_ekstrakurikuler, undefined, row.pertemuan_ekstrakurikuler.tanggal); }
    catch (e) { if (e.status !== 403) throw e; berlaku = false; }
    result.set(row.id_pertemuan_ekstrakurikuler, { id_penugasan: row.id, id_siswa: m.id_siswa, nama: m.siswa.nama, berlaku });
  }
  return result;
}
async function endMemberTasks(req, memberId, t) {
  const audit = require('./audit');
  for (const key of ['pj_pertemuan', 'pengurus_pendaftaran']) {
    const rows = await models[key].findAll({ where: { id_keanggotaan_ekstrakurikuler: memberId, waktu_berakhir: null }, ...options(t) });
    for (const row of rows) {
      const before = row.toJSON();
      await row.update({ waktu_berakhir: new Date() }, { transaction: t });
      await audit(req, key, row.id, before, row.toJSON(), 'AKHIRI_TUGAS_KEANGGOTAAN', t);
    }
  }
}
module.exports = { endMemberTasks, meetingResponsibles, activeTask, options, periodContext, period, teacher, membership, studentMeeting, studentRegistration, taskRows, reviews, denied };
