const { QueryTypes } = require('sequelize');
const { sequelize, models } = require('../models');
const { today } = require('../controllers/auth.controller');
const audit = require('./audit');
const fail = require('./api-error');
const access = require('./ekskul-delegation');
const { id, string, invalid } = require('../controllers/kesiswaan.controller').validation;
const attendanceStatuses = ['HADIR', 'IZIN', 'SAKIT', 'ALFA'];
const conflict = message => fail(409, 'STATE_CONFLICT', message);
const send = (res, data) => res.json({ data });
const select = (sql, replacements = {}, transaction) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements, transaction });
function actor(req, action) {
  return { ['id_guru_' + action]: req.user.kind === 'guru' ? req.user.id : null,
    ['id_siswa_' + action]: req.user.kind === 'siswa' ? req.user.id : null };
}
module.exports = function attendanceHandlers(ownMeeting) {
const handlers = {};
// Buka / tutup sesi presensi
handlers.openAttendance = async (req, res) => {
  const saved = await sequelize.transaction(async t => {
    const row = await ownMeeting(req, req.params.id, t);
    await access.period(row.id_periode_ekstrakurikuler, t);
    if (row.status_pertemuan !== 'TERJADWAL') throw conflict('Pertemuan tidak aktif.');
    if (row.status_presensi !== 'BELUM_DIBUKA') throw conflict('Sesi presensi sudah dibuka atau ditutup.');
    if (row.tanggal !== today()) throw conflict('Sesi presensi hanya dapat dibuka pada hari pertemuan.');
    const before = row.toJSON();
    await row.update({ status_presensi: 'DIBUKA', ...actor(req, 'pembuka'), waktu_buka: new Date() }, { transaction: t });
    await audit(req, 'pertemuan', row.id, before, row.toJSON(), 'BUKA_PRESENSI_EKSKUL', t);
    return row;
  });
  send(res, saved);
};
handlers.closeAttendance = async (req, res) => {
  const saved = await sequelize.transaction(async t => {
    const row = await ownMeeting(req, req.params.id, t);
    if (row.status_presensi !== 'DIBUKA') throw conflict('Sesi presensi belum dibuka.');
    // Closing preserves missing records as Belum Diisi; only Pembina records attendance.
    const before = row.toJSON();
    await row.update({ status_presensi: 'DITUTUP', status_pertemuan: 'SELESAI', ...actor(req, 'penutup'), waktu_tutup: new Date(),
      hash_token_qr: null, token_kedaluwarsa: null }, { transaction: t });
    await audit(req, 'pertemuan', row.id, before, row.toJSON(), 'TUTUP_PRESENSI_EKSKUL', t);
    return row.toJSON();
  });
  send(res, saved);
};

handlers.attendance = async (req, res) => {
  const meeting = await ownMeeting(req, req.params.id);
  const context = await access.periodContext(meeting.id_periode_ekstrakurikuler);
  const rows = await select(`SELECT k.id AS id_keanggotaan, s.id AS id_siswa, s.nama, s.nisn,
      p.status_kehadiran, p.waktu_pencatatan, p.keterangan
    FROM keanggotaan_ekstrakurikuler k JOIN siswa s ON s.id=k.id_siswa
    JOIN masa_keanggotaan m ON m.id_keanggotaan_ekstrakurikuler=k.id AND m.tanggal_mulai<=:d AND (m.tanggal_selesai IS NULL OR m.tanggal_selesai>=:d)
    LEFT JOIN presensi_ekstrakurikuler p ON p.id_pertemuan_ekstrakurikuler=:m AND p.id_keanggotaan_ekstrakurikuler=k.id
    WHERE k.id_periode_ekstrakurikuler=:p ORDER BY s.nama`, { p: meeting.id_periode_ekstrakurikuler, d: meeting.tanggal, m: meeting.id });
  send(res, { pertemuan: meeting, anggota: rows, konteks_aktif: context.active });
};
// Presensi manual oleh pembina. Boleh dikoreksi selama pertemuan belum dibatalkan.
handlers.markAttendance = async (req, res) => {
  const entries = req.body?.presensi;
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 200) throw invalid('Kirim 1 sampai 200 data presensi.');
  const parsed = entries.map(e => {
    if (!attendanceStatuses.includes(e?.status_kehadiran)) throw invalid('Status kehadiran tidak valid.');
    return { member: id(e.id_keanggotaan), status: e.status_kehadiran, note: string(e.keterangan, 'Keterangan', 191, true) };
  });
  if (new Set(parsed.map(p => p.member)).size !== parsed.length) throw invalid('Anggota dobel dalam satu permintaan.');
  const result = await sequelize.transaction(async t => {
    const meeting = await ownMeeting(req, req.params.id, t);
    const context = await access.periodContext(meeting.id_periode_ekstrakurikuler, t);
    if (req.user.kind === 'siswa' && meeting.status_presensi !== 'DIBUKA') throw conflict('Siswa hanya dapat mencatat atau memperbaiki presensi selama sesi terbuka.');
    if (meeting.status_pertemuan === 'DIBATALKAN') throw conflict('Pertemuan dibatalkan.');
    if (meeting.status_presensi === 'BELUM_DIBUKA') throw conflict('Buka sesi presensi terlebih dahulu.');
    const valid = await select(`SELECT k.id FROM keanggotaan_ekstrakurikuler k
      JOIN masa_keanggotaan m ON m.id_keanggotaan_ekstrakurikuler=k.id AND m.tanggal_mulai<=:d AND (m.tanggal_selesai IS NULL OR m.tanggal_selesai>=:d)
      WHERE k.id_periode_ekstrakurikuler=:p AND k.id IN (:ids)`, { p: meeting.id_periode_ekstrakurikuler, d: meeting.tanggal, ids: parsed.map(p => p.member) }, t);
    if (valid.length !== parsed.length) throw invalid('Ada anggota yang bukan anggota aktif kegiatan ini.');
    const corrected = meeting.status_presensi === 'DITUTUP';
    for (const p of parsed) {
      const existing = await models.presensi_ekskul.findOne({ where: { id_pertemuan_ekstrakurikuler: meeting.id, id_keanggotaan_ekstrakurikuler: p.member }, transaction: t, lock: t.LOCK.UPDATE });
      if (!context.active && (!existing || req.user.kind !== 'guru')) throw fail(403, 'INACTIVE_CONTEXT', 'Ekskul atau periode nonaktif. Guru hanya dapat mengoreksi catatan yang sudah ada dengan alasan.');
      if (!existing && meeting.status_presensi !== 'DIBUKA') throw conflict('Pencatatan awal memerlukan sesi terbuka.');
      if (existing && !p.note) throw invalid('Alasan koreksi wajib diisi.');
      const values = { ...actor(req, 'pencatat'), status_kehadiran: p.status, waktu_pencatatan: new Date(), keterangan: p.note };
      if (existing) {
        const before = existing.toJSON();
        await existing.update(values, { transaction: t });
        await audit(req, 'presensi_ekskul', existing.id, before, existing.toJSON(), corrected ? 'KOREKSI_PRESENSI_EKSKUL' : 'UBAH_PRESENSI_EKSKUL', t);
      } else {
        const row = await models.presensi_ekskul.create({ id_pertemuan_ekstrakurikuler: meeting.id, id_keanggotaan_ekstrakurikuler: p.member, ...values }, { transaction: t });
        await audit(req, 'presensi_ekskul', row.id, null, row.toJSON(), 'CATAT_PRESENSI_EKSKUL', t);
      }
    }
    return { dicatat: parsed.length, koreksi: corrected };
  });
  send(res, result);
};

// Rekap kehadiran anggota per kegiatan.
return handlers;
};
