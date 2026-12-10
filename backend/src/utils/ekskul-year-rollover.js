const { Op } = require('sequelize');
const { models } = require('../models');
const audit = require('./audit');

// Periode lama tetap untuk laporan historis. Anggota dan pembina aktif mendapat
// catatan baru di tahun yang diaktifkan; pemanggilan ulang tidak membuat duplikat.
module.exports = async function rolloverEkskulYear(req, year, transaction) {
  const previousYear = await models.tahun.findOne({
    where: { tanggal_mulai: { [Op.lt]: year.tanggal_mulai } },
    order: [['tanggal_mulai', 'DESC'], ['id', 'DESC']], transaction,
  });
  const clubs = await models.ekskul.findAll({ transaction });
  for (const club of clubs) {
    const old = previousYear && await models.periode_ekskul.findOne({
      where: { id_ekstrakurikuler: club.id, id_tahun_ajaran: previousYear.id }, transaction,
    });
    const activeMembers = old ? await models.anggota.findAll({
      where: { id_periode_ekstrakurikuler: old.id }, transaction,
    }) : [];
    const carried = [];
    for (const member of activeMembers) {
      const [span, student] = await Promise.all([
        models.masa.findOne({ where: {
          id_keanggotaan_ekstrakurikuler: member.id,
          tanggal_mulai: { [Op.lte]: previousYear.tanggal_selesai },
          tanggal_selesai: null,
        }, transaction }),
        models.siswa.findByPk(member.id_siswa, { transaction }),
      ]);
      if (span && student?.status_siswa === 'AKTIF') carried.push(member);
    }
    const [period, created] = await models.periode_ekskul.findOrCreate({
      where: { id_ekstrakurikuler: club.id, id_tahun_ajaran: year.id },
      defaults: {
        kapasitas: old?.kapasitas == null ? null : Math.max(old.kapasitas, carried.length),
        pendaftaran_mulai: null, pendaftaran_selesai: null,
        status_pendaftaran: 'DITUTUP',
        status_kegiatan: club.status === 'AKTIF' && (!old || old.status_kegiatan === 'AKTIF') ? 'AKTIF' : 'NONAKTIF',
      }, transaction,
    });
    if (created) await audit(req, 'periode_ekskul', period.id, null, period.toJSON(), 'LANJUTKAN_PERIODE_EKSKUL', transaction);
    if (!created && period.kapasitas != null && period.kapasitas < carried.length) {
      const before = period.toJSON();
      await period.update({ kapasitas: carried.length }, { transaction });
      await audit(req, 'periode_ekskul', period.id, before, period.toJSON(), 'SESUAIKAN_KAPASITAS_LANJUTAN', transaction);
    }
    if (!old || club.status !== 'AKTIF' || old.status_kegiatan !== 'AKTIF') continue;
    for (const member of carried) {
      const [next, added] = await models.anggota.findOrCreate({
        where: { id_siswa: member.id_siswa, id_periode_ekstrakurikuler: period.id },
        defaults: { id_siswa: member.id_siswa, id_periode_ekstrakurikuler: period.id }, transaction,
      });
      if (added) await audit(req, 'anggota', next.id, null, next.toJSON(), 'LANJUTKAN_ANGGOTA_EKSKUL', transaction);
      if (await models.masa.count({ where: { id_keanggotaan_ekstrakurikuler: next.id }, transaction })) continue;
      const span = await models.masa.create({
        id_keanggotaan_ekstrakurikuler: next.id, tanggal_mulai: year.tanggal_mulai,
        tanggal_selesai: null, alasan_berakhir: null,
      }, { transaction });
      await audit(req, 'masa', span.id, null, span.toJSON(), 'LANJUTKAN_MASA_EKSKUL', transaction);
    }
    const coaches = await models.pembina.findAll({ where: {
      id_periode_ekstrakurikuler: old.id,
      tanggal_mulai: { [Op.lte]: previousYear.tanggal_selesai },
      tanggal_selesai: null,
    }, transaction });
    for (const coach of coaches) {
      const teacher = await models.guru.findByPk(coach.id_guru, { transaction });
      if (teacher?.status_akun !== 'AKTIF') continue;
      if (await models.pembina.count({ where: {
        id_guru: coach.id_guru, id_periode_ekstrakurikuler: period.id,
      }, transaction })) continue;
      const next = await models.pembina.create({
        id_guru: coach.id_guru, id_periode_ekstrakurikuler: period.id,
        tanggal_mulai: year.tanggal_mulai, tanggal_selesai: null,
      }, { transaction });
      await audit(req, 'pembina', next.id, null, next.toJSON(), 'LANJUTKAN_PEMBINA_EKSKUL', transaction);
    }
  }
};
