'use strict';
const { Op } = require('sequelize');
const { models } = require('../../models');
const {
  ID_MONTHS_FULL,
  requireParent,
  jakartaDate,
  fmtTime,
  fmtDate,
  pointsFromHasil,
  resolveChildContext,
  getHomeroomTeacher,
} = require('./helpers');

exports.dashboard = async (req, res) => {
  requireParent(req);
  const { children, child } = await resolveChildContext(req);
  const today = jakartaDate();
  const [curYear, curMonth] = today.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  const lastDay = new Date(curYear, curMonth, 0).getDate();
  const startDate = `${curYear}-${pad(curMonth)}-01`;
  const endDate = `${curYear}-${pad(curMonth)}-${pad(lastDay)}`;
  const monthName = `${ID_MONTHS_FULL[curMonth - 1]} ${curYear}`;

  const unreadNotifs = (await require('../notifications.controller').visible(req, 'orang_tua')).rows.filter(r => !r.waktu_dibaca).length;

  if (!child) {
    return res.set('Cache-Control', 'no-store').json({
      data: {
        children: [],
        child: null,
        month_name: monthName,
        attendance_summary: {
          hadir: 0,
          izin: 0,
          terlambat: 0,
          alfa: 0,
          total_sessions: 0,
          rate_percentage: 0,
          predicate: 'Belum Ada Data',
        },
        points_summary: { total_points: 0, total_achievements: 0, earned_badges: 0, total_badges: 0 },
        discipline_summary: { active_cases: 0, status_label: '0 Pelanggaran • Tertib' },
        extracurricular_summary: { enrolled_count: 0 },
        recent_activity: null,
        homeroom_teacher: null,
        unread_notifications: unreadNotifs,
      },
    });
  }

  const sharedHistory=await require('../../utils/attendance-history').history(child.id,{year:curYear,month:curMonth});
  const stats={...sharedHistory.stats,terlambat:sharedHistory.stats.telat,izin:sharedHistory.stats.izin+sharedHistory.stats.sakit};
  const countedSessions=sharedHistory.calendar_records.filter(r=>!['BELUM_DIISI','PENGECUALIAN_SAH'].includes(r.status)).length;
  const ratePercentage=sharedHistory.stats.rate_percentage;
  const predicate = countedSessions === 0
    ? 'Belum Ada Data'
    : ratePercentage >= 90
      ? 'Sangat Baik'
      : ratePercentage >= 75
        ? 'Baik'
        : 'Perlu Perhatian';

  const participations = await models.peserta.findAll({
    where: { id_siswa: child.id },
    include: [{ model: models.portofolio, as: 'portofolio', required: true, where: { jenis: 'PRESTASI', status_catatan: 'AKTIF' } }],
  });
  let totalPoints = 0;
  for (const pp of participations) {
    totalPoints += pointsFromHasil(pp.portofolio?.hasil_prestasi);
  }

  const [totalBadges, earnedBadges, activeViolations, enrolledEkskul, latestPresensi, homeroomTeacher] =
    await Promise.all([
      models.level.count(),
      models.pencapaian.count({ where: { id_siswa: child.id, aktif: true } }),
      models.laporan.count({
        where: { id_siswa: child.id, status_tindak_lanjut: { [Op.notIn]: ['SELESAI', 'DIBATALKAN'] } },
      }),
      models.anggota.count({ where: { id_siswa: child.id } }),
      models.presensi.findOne({
        where: { id_siswa: child.id },
        include: [{ model: models.sesi, as: 'sesi_presensi_sekolah', required: true }],
        order: [['waktu_presensi', 'DESC'], ['id', 'DESC']],
      }),
      getHomeroomTeacher(child.classroom_id),
    ]);

  let recentActivity = null;
  if (latestPresensi) {
    const s = latestPresensi.sesi_presensi_sekolah;
    const statusLabel = latestPresensi.status_kehadiran === 'HADIR'
      ? 'Tercatat hadir'
      : latestPresensi.status_kehadiran === 'TERLAMBAT'
        ? 'Tercatat terlambat'
        : `Status: ${latestPresensi.status_kehadiran}`;
    recentActivity = {
      title: s.jenis_sesi === 'ZUHUR' ? 'Presensi Salat Zuhur' : 'Gerbang Masuk SMAN 12',
      description: `${statusLabel}${latestPresensi.keterangan ? ` • ${latestPresensi.keterangan}` : ''}`,
      time: fmtTime(latestPresensi.waktu_presensi),
      date: fmtDate(s.tanggal),
      status: latestPresensi.status_kehadiran,
    };
  }

  res.set('Cache-Control', 'no-store').json({
    data: {
      children,
      child,
      month_name: monthName,
      attendance_summary: {
        hadir: stats.hadir,
        izin: stats.izin,
        terlambat: stats.terlambat,
        alfa: stats.alfa,
        total_sessions: countedSessions,
        rate_percentage: ratePercentage,
        predicate,
      },
      points_summary: {
        total_points: totalPoints,
        total_achievements: participations.length,
        earned_badges: earnedBadges,
        total_badges: totalBadges,
      },
      discipline_summary: {
        active_cases: activeViolations,
        status_label: activeViolations === 0
          ? '0 Pelanggaran • Tertib'
          : `${activeViolations} Pelanggaran Aktif`,
      },
      extracurricular_summary: {
        enrolled_count: enrolledEkskul,
      },
      recent_activity: recentActivity,
      homeroom_teacher: homeroomTeacher,
      unread_notifications: unreadNotifs,
    },
  });
};
