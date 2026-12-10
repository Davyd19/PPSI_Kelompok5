const { Op } = require('sequelize');
const { models } = require('../models');
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

async function dispatchNotice({ eventKey, studentId, audience, type, title, content, target, targetId, opts, transaction }) {
  if (!studentId) return;
  const recipients = [];
  if (audience === 'parent') {
    const links = await models.hubungan.findAll({ where: { id_siswa: studentId, tanggal_mulai: { [Op.lte]: day() }, [Op.or]: [{ tanggal_selesai: null }, { tanggal_selesai: { [Op.gte]: day() } }] }, ...opts });
    for (const parentId of new Set(links.map(l => l.id_orang_tua))) {
      const parent = await models.orang_tua.findByPk(parentId, opts);
      if (parent?.status_akun === 'AKTIF') recipients.push({ id_orang_tua: parentId });
    }
  } else recipients.push({ id_siswa: studentId });
  if (!recipients.length) return;
  const [notification, created] = await models.notifikasi.findOrCreate({ where: { kunci_kejadian: eventKey }, defaults: {
    jenis: type, judul: title, isi: content, waktu_dibuat: new Date(), id_siswa_terkait: studentId, tujuan: target, identitas_tujuan: targetId
  }, transaction });
  if (created) await models.penerima.bulkCreate(recipients.map(r => ({ ...r, id_notifikasi: notification.id })), opts);
}

// Called by audit inside the business transaction. Never notify from private text.
module.exports = async function notifyChange({ key, id, before, after, action, eventId, transaction }) {
  const opts = { transaction };
  const notices = [];
  if (key === 'presensi' && (!before || before.status_kehadiran !== after?.status_kehadiran)) {
    const row = await models.presensi.findByPk(id, opts);
    if (!row) return;
    const session = await models.sesi.findByPk(row.id_sesi_presensi_sekolah, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: row.id_siswa,
      audience: 'parent',
      type: 'PRESENSI',
      title: before ? 'Koreksi presensi sekolah' : 'Presensi sekolah tercatat',
      content: 'Presensi ' + session.jenis_sesi + ' tanggal ' + session.tanggal + ': ' + row.status_kehadiran + '.',
      target: 'PRESENSI',
      targetId: session.id,
    });
    if (['ALFA', 'TERLAMBAT'].includes(row.status_kehadiran)) {
      notices.push({
        eventKey: 'audit:' + eventId + ':siswa',
        studentId: row.id_siswa,
        audience: 'student',
        type: 'PRESENSI',
        title: before ? 'Koreksi presensi perlu perhatian' : 'Peringatan presensi sekolah',
        content: 'Presensi ' + session.jenis_sesi + ' tanggal ' + session.tanggal + ' tercatat ' + row.status_kehadiran + '.',
        target: 'PRESENSI',
        targetId: session.id,
      });
    }
  } else if (key === 'laporan' && after?.status_verifikasi === 'TERVERIFIKASI' && before?.status_verifikasi !== 'TERVERIFIKASI') {
    const row = await models.laporan.findByPk(id, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: row.id_siswa,
      audience: 'parent',
      type: 'PENANGANAN',
      title: 'Laporan pelanggaran telah diverifikasi',
      content: 'Laporan kejadian anak telah diperiksa. Hubungi wali kelas untuk informasi tindak lanjut yang dapat dibagikan.',
      target: 'PENANGANAN',
      targetId: row.id_penanganan_siswa || null,
    });
    notices.push({
      eventKey: 'audit:' + eventId + ':siswa',
      studentId: row.id_siswa,
      audience: 'student',
      type: 'PENANGANAN',
      title: 'Laporan kejadian telah diperiksa',
      content: 'Laporan kejadian Anda telah diverifikasi. Hubungi Kesiswaan untuk informasi tindak lanjut.',
      target: 'PENANGANAN',
      targetId: null,
    });
  } else if (key === 'riwayat' && after?.ringkasan_diizinkan && (after.orang_tua_dilibatkan || after.jenis === 'RENCANA_KONSELING')) {
    const row = await models.riwayat.findByPk(id, opts);
    const owner = row.id_penanganan_siswa ? await models.penanganan.findByPk(row.id_penanganan_siswa, opts) : await models.laporan.findByPk(row.id_laporan_pelanggaran, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: owner.id_siswa,
      audience: 'parent',
      type: 'PENANGANAN',
      title: after.jenis === 'RENCANA_KONSELING' ? 'Jadwal pendampingan anak' : 'Informasi tindak lanjut anak',
      content: row.ringkasan_diizinkan,
      target: 'PENANGANAN',
      targetId: row.id_penanganan_siswa,
    });
    if (after.jenis === 'RENCANA_KONSELING') {
      notices.push({
        eventKey: 'audit:' + eventId + ':siswa',
        studentId: owner.id_siswa,
        audience: 'student',
        type: 'PENANGANAN',
        title: 'Jadwal konseling terjadwal',
        content: row.ringkasan_diizinkan,
        target: 'PENANGANAN',
        targetId: row.id_penanganan_siswa,
      });
    }
  } else if (key === 'pendaftaran' && action === 'KEPUTUSAN_PENDAFTARAN_EKSKUL' && before?.status_keputusan !== after?.status_keputusan) {
    const row = await models.pendaftaran.findByPk(id, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: row.id_siswa,
      audience: 'student',
      type: 'EKSKUL',
      title: 'Hasil pendaftaran ekstrakurikuler',
      content: 'Status pengajuan Anda: ' + row.status_keputusan + '. Silakan lihat detail ekskul.',
      target: 'EKSKUL',
      targetId: row.id_periode_ekstrakurikuler,
    });
  } else if (['pj_pertemuan','pengurus_pendaftaran'].includes(key) && ['TUGASKAN_PJ_PERTEMUAN','TUGASKAN_PENGURUS_PENDAFTARAN','AKHIRI_TUGAS_EKSKUL','AKHIRI_TUGAS_KEANGGOTAAN'].includes(action)) {
    const row = await models[key].findByPk(id, opts);
    const member = await models.anggota.findByPk(row.id_keanggotaan_ekstrakurikuler, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: member.id_siswa,
      audience: 'student',
      type: 'TUGAS_EKSKUL',
      title: action.startsWith('AKHIRI_TUGAS') ? 'Tugas ekskul berakhir' : 'Penugasan ekskul baru',
      content: key === 'pj_pertemuan' ? 'Penugasan penanggung jawab pertemuan Anda telah diperbarui.' : 'Penugasan pengurus pendaftaran Anda telah diperbarui.',
      target: 'TUGAS_EKSKUL',
      targetId: id,
    });
  } else if (key === 'pengajuan_prestasi' && action === 'PUTUSKAN_PENGAJUAN_PRESTASI' && before?.status === 'MENUNGGU' && ['DITERIMA', 'DITOLAK'].includes(after?.status)) {
    const row = await models.pengajuan_prestasi.findByPk(id, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: row.id_siswa,
      audience: 'student',
      type: 'PENGAJUAN_PRESTASI',
      title: 'Hasil pengajuan prestasi',
      content: 'Pengajuan prestasi Anda ' + (row.status === 'DITERIMA' ? 'diterima.' : 'ditolak. Lihat catatan pemeriksa pada pengajuan Anda.'),
      target: 'PENGAJUAN_PRESTASI',
      targetId: id,
    });
  } else if (key === 'pencapaian' && ['BERI_BADGE','AKTIFKAN_BADGE','CABUT_BADGE'].includes(action)) {
    const row = await models.pencapaian.findByPk(id, opts);
    notices.push({
      eventKey: 'audit:' + eventId,
      studentId: row.id_siswa,
      audience: 'student',
      type: 'BADGE',
      title: action === 'CABUT_BADGE' ? 'Pencapaian badge diperbarui' : 'Badge berhasil diperoleh',
      content: action === 'CABUT_BADGE' ? 'Hasil perhitungan terbaru mengubah status badge Anda. Lihat koleksi untuk progres terkini.' : 'Anda memenuhi syarat badge. Lihat koleksi badge Anda.',
      target: 'BADGE',
      targetId: row.id_level_badge,
    });
  } else return;

  for (const notice of notices) {
    await dispatchNotice({ ...notice, opts, transaction });
  }
};
