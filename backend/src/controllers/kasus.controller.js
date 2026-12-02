const { Op, QueryTypes } = require('sequelize');
const { sequelize, models } = require('../models');
const { today } = require('./auth.controller');
const audit = require('../utils/audit');
const fail = require('../utils/api-error');

const invalid = (message, details) => fail(422, 'VALIDATION_ERROR', message, details);
const conflict = message => fail(409, 'STATE_CONFLICT', message);
const forbidden = message => fail(403, 'FORBIDDEN', message);
const missing = () => fail(404, 'NOT_FOUND', 'Kasus tidak ditemukan.');
const send = (res, data, status = 200) => res.status(status).json({ data });
const select = (sql, replacements = {}) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements });

function string(value, label, max, optional = false) {
  if (optional && (value == null || value === '')) return null;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw invalid(label + ' wajib diisi.');
  return value.trim();
}

function parseId(value) {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw invalid('ID tidak valid.');
  return Number(value);
}

function parseDate(value, label) {
  if (!value) throw invalid(label + ' wajib diisi.');
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) throw invalid(label + ' tidak valid.');
  return d;
}

function makeRiwayatOwner(laporan, idPenanganan) {
  const pId = idPenanganan || laporan?.id_penanganan_siswa || null;
  return {
    id_penanganan_siswa: pId,
    id_laporan_pelanggaran: pId ? null : (laporan?.id || null)
  };
}

async function getWaliKelasIds(guruId) {
  const currentDate = today();
  const rows = await models.wali.findAll({
    where: {
      id_guru: guruId,
      tanggal_mulai: { [Op.lte]: currentDate },
      [Op.or]: [{ tanggal_selesai: null }, { tanggal_selesai: { [Op.gte]: currentDate } }]
    }
  });
  return rows.map(r => r.id_kelas);
}

function baseQuerySql(whereClause = '') {
  return `
    SELECT 
      l.id,
      l.id_siswa,
      s.nama AS nama_siswa,
      s.nis,
      s.nisn,
      COALESCE(c.nama, 'Tanpa Kelas') AS kelas,
      c.id AS id_kelas,
      k.nama AS kategori,
      l.waktu_kejadian AS tanggal_laporan,
      l.uraian AS deskripsi,
      NULL AS tempat_kejadian,
      g.nama AS pelapor,
      l.hasil_verifikasi AS catatan_verifikasi,
      l.status_verifikasi,
      l.id_penanganan_siswa,
      ps.status AS status_penanganan,
      CASE
        WHEN l.status_verifikasi = 'MENUNGGU' THEN 'MENUNGGU_VERIFIKASI'
        WHEN l.status_verifikasi = 'DITOLAK' THEN 'SELESAI_DITUTUP'
        WHEN ps.status IN ('SELESAI', 'SELESAI_DITUTUP') THEN 'SELESAI_DITUTUP'
        WHEN ps.status IN ('DIRUJUK', 'DIRUJUK_ESKALASI') THEN 'DIRUJUK_ESKALASI'
        WHEN ps.status = 'RENCANA_KONSELING_AKTIF' THEN 'RENCANA_KONSELING_AKTIF'
        WHEN ps.status IN ('DALAM_PEMBINAAN', 'TERBUKA', 'DALAM_PENANGANAN') THEN 'DALAM_PEMBINAAN'
        ELSE 'DALAM_PEMBINAAN'
      END AS status
    FROM laporan_pelanggaran l
    JOIN siswa s ON s.id = l.id_siswa
    JOIN versi_aturan_penanganan a ON a.id = l.id_versi_aturan_penanganan
    JOIN kategori_pelanggaran k ON k.id = a.id_kategori_pelanggaran
    JOIN guru g ON g.id = l.id_guru_pelapor
    LEFT JOIN penanganan_siswa ps ON ps.id = l.id_penanganan_siswa
    LEFT JOIN kelas c ON c.id = (
      SELECT r.id_kelas FROM riwayat_kelas_siswa r
      WHERE r.id_siswa = l.id_siswa
        AND r.tanggal_mulai <= DATE(l.waktu_kejadian + INTERVAL 7 HOUR)
        AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai >= DATE(l.waktu_kejadian + INTERVAL 7 HOUR))
      ORDER BY r.tanggal_mulai DESC, r.id DESC LIMIT 1
    )
    ${whereClause ? 'WHERE ' + whereClause : ''}
    ORDER BY l.waktu_kejadian DESC, l.id DESC
  `;
}

async function fetchCaseDetail(caseId) {
  const sql = baseQuerySql('l.id = :id');
  const rows = await select(sql, { id: caseId });
  if (!rows || rows.length === 0) throw missing();
  const k = rows[0];

  // Riwayat
  const riwayatSql = `
    SELECT 
      rw.id,
      rw.waktu AS tanggal,
      rw.jenis,
      COALESCE(rw.ringkasan_diizinkan, rw.isi_internal, rw.jenis) AS deskripsi,
      COALESCE(g.nama, 'Guru') AS oleh
    FROM riwayat_penanganan rw
    JOIN guru g ON g.id = rw.id_guru_pencatat
    WHERE rw.id_laporan_pelanggaran = :caseId
       OR (:penangananId IS NOT NULL AND rw.id_penanganan_siswa = :penangananId)
    ORDER BY rw.waktu ASC, rw.id ASC
  `;
  const riwayatRows = await select(riwayatSql, {
    caseId: k.id,
    penangananId: k.id_penanganan_siswa || null
  });

  const fullRiwayat = [
    {
      id: 0,
      tanggal: k.tanggal_laporan,
      jenis: 'Laporan Masuk',
      deskripsi: k.deskripsi || 'Laporan pelanggaran diterima.',
      oleh: k.pelapor || 'Sistem'
    },
    ...riwayatRows
  ];

  return {
    id: k.id,
    nama_siswa: k.nama_siswa,
    kelas: k.kelas,
    kategori: k.kategori,
    tanggal_laporan: k.tanggal_laporan,
    status: k.status,
    deskripsi: k.deskripsi,
    tempat_kejadian: k.tempat_kejadian,
    pelapor: k.pelapor,
    catatan_verifikasi: k.catatan_verifikasi,
    id_penanganan_siswa: k.id_penanganan_siswa,
    id_siswa: k.id_siswa,
    id_kelas: k.id_kelas,
    riwayat: fullRiwayat
  };
}

// ──────────────────────────────────────────
// GURU BK CONTROLLERS
// ──────────────────────────────────────────

exports.daftarKasusGuruBk = async (req, res) => {
  const allRows = await select(baseQuerySql());
  const filterStatus = req.query.status;
  const filtered = filterStatus ? allRows.filter(r => r.status === filterStatus) : allRows;
  send(res, filtered);
};

exports.detailKasusGuruBk = async (req, res) => {
  const caseId = parseId(req.params.id);
  const detail = await fetchCaseDetail(caseId);
  send(res, detail);
};

exports.verifikasiLaporan = async (req, res) => {
  const caseId = parseId(req.params.id);
  const hasil = string(req.body?.hasil, 'Hasil verifikasi', 20);
  if (!['TERIMA', 'TOLAK'].includes(hasil)) throw invalid('Hasil verifikasi harus TERIMA atau TOLAK.');
  const catatan = string(req.body?.catatan, 'Catatan verifikasi', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!laporan) throw missing();
    if (laporan.status_verifikasi !== 'MENUNGGU') throw conflict('Laporan sudah pernah diverifikasi.');

    const before = laporan.toJSON();
    const now = new Date();

    let idPenanganan = laporan.id_penanganan_siswa;
    if (hasil === 'TERIMA') {
      if (!idPenanganan) {
        const penanganan = await models.penanganan.create({
          id_siswa: laporan.id_siswa,
          id_guru_bk_penanggung_jawab: req.user.id,
          tanggal_dibuka: today(),
          sumber_pengajuan: 'LAPORAN_PELANGGARAN',
          alasan_pembukaan: laporan.uraian.slice(0, 190),
          status: 'DALAM_PEMBINAAN',
          ringkasan_diizinkan: 'Laporan diverifikasi dan masuk pembinaan.'
        }, { transaction: t });
        idPenanganan = penanganan.id;
      } else {
        await models.penanganan.update(
          { status: 'DALAM_PEMBINAAN' },
          { where: { id: idPenanganan }, transaction: t }
        );
      }

      await laporan.update({
        status_verifikasi: 'TERVERIFIKASI',
        id_guru_pemeriksa: req.user.id,
        waktu_verifikasi: now,
        hasil_verifikasi: catatan,
        status_tindak_lanjut: 'DALAM_PENANGANAN',
        id_penanganan_siswa: idPenanganan
      }, { transaction: t });

      await models.riwayat.create({
        id_penanganan_siswa: idPenanganan,
        id_laporan_pelanggaran: null,
        id_guru_pencatat: req.user.id,
        jenis: 'VERIFIKASI',
        waktu: now,
        isi_internal: catatan,
        ringkasan_diizinkan: 'Laporan diverifikasi & diterima oleh Guru BK: ' + catatan,
        orang_tua_dilibatkan: false,
        hasil_keputusan: 'TERIMA'
      }, { transaction: t });
    } else {
      await laporan.update({
        status_verifikasi: 'DITOLAK',
        id_guru_pemeriksa: req.user.id,
        waktu_verifikasi: now,
        hasil_verifikasi: catatan,
        status_tindak_lanjut: 'SELESAI'
      }, { transaction: t });

      await models.riwayat.create({
        id_penanganan_siswa: idPenanganan || null,
        id_laporan_pelanggaran: idPenanganan ? null : laporan.id,
        id_guru_pencatat: req.user.id,
        jenis: 'VERIFIKASI',
        waktu: now,
        isi_internal: catatan,
        ringkasan_diizinkan: 'Laporan ditolak / minta revisi: ' + catatan,
        orang_tua_dilibatkan: false,
        hasil_keputusan: 'TOLAK'
      }, { transaction: t });
    }

    await audit(req, 'laporan', laporan.id, before, laporan.toJSON(), 'VERIFIKASI_PELANGGARAN', t);
    return { success: true };
  });

  send(res, result);
};

exports.getRencanaKonseling = async (req, res) => {
  const caseId = parseId(req.params.id);
  const laporan = await models.laporan.findByPk(caseId);
  if (!laporan) throw missing();

  if (!laporan.id_penanganan_siswa) {
    return send(res, null);
  }

  const rencana = await models.rencana.findOne({
    where: { id_penanganan_siswa: laporan.id_penanganan_siswa },
    order: [['id', 'DESC']]
  });

  if (!rencana) return send(res, null);

  send(res, {
    id: rencana.id,
    id_kasus: caseId,
    tujuan: rencana.tujuan,
    bentuk_kegiatan: rencana.bentuk_kegiatan,
    jadwal: rencana.jadwal,
    rencana_tindak_lanjut: rencana.rencana_tindak_lanjut
  });
};

exports.simpanRencanaKonseling = async (req, res) => {
  const caseId = parseId(req.params.id);
  const tujuan = string(req.body?.tujuan, 'Tujuan konseling', 5000);
  const bentukKegiatan = string(req.body?.bentuk_kegiatan, 'Bentuk kegiatan', 190);
  const jadwal = parseDate(req.body?.jadwal, 'Jadwal konseling');
  const tindakLanjut = string(req.body?.rencana_tindak_lanjut, 'Rencana tindak lanjut', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!laporan) throw missing();

    let idPenanganan = laporan.id_penanganan_siswa;
    if (!idPenanganan) {
      const penanganan = await models.penanganan.create({
        id_siswa: laporan.id_siswa,
        id_guru_bk_penanggung_jawab: req.user.id,
        tanggal_dibuka: today(),
        sumber_pengajuan: 'LAPORAN_PELANGGARAN',
        alasan_pembukaan: laporan.uraian.slice(0, 190),
        status: 'RENCANA_KONSELING_AKTIF',
        ringkasan_diizinkan: 'Rencana konseling disusun.'
      }, { transaction: t });
      idPenanganan = penanganan.id;
      await laporan.update({ id_penanganan_siswa: idPenanganan }, { transaction: t });
    } else {
      await models.penanganan.update(
        { status: 'RENCANA_KONSELING_AKTIF' },
        { where: { id: idPenanganan }, transaction: t }
      );
    }

    let rencana = await models.rencana.findOne({
      where: { id_penanganan_siswa: idPenanganan },
      transaction: t,
      lock: t.LOCK.UPDATE
    });

    if (rencana) {
      await rencana.update({
        tujuan,
        bentuk_kegiatan: bentukKegiatan,
        jadwal,
        rencana_tindak_lanjut: tindakLanjut,
        status: 'DIRENCANAKAN'
      }, { transaction: t });
    } else {
      rencana = await models.rencana.create({
        id_penanganan_siswa: idPenanganan,
        id_guru_penyusun: req.user.id,
        tujuan,
        bentuk_kegiatan: bentukKegiatan,
        jadwal,
        rencana_tindak_lanjut: tindakLanjut,
        status: 'DIRENCANAKAN'
      }, { transaction: t });
    }

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan, idPenanganan),
      id_rencana_konseling: rencana.id,
      id_guru_pencatat: req.user.id,
      jenis: 'RENCANA_KONSELING',
      waktu: new Date(),
      isi_internal: `Tujuan: ${tujuan}\nKegiatan: ${bentukKegiatan}\nTindak lanjut: ${tindakLanjut}`,
      ringkasan_diizinkan: `Rencana Konseling: ${tujuan} (${bentukKegiatan})`,
      arahan_tindak_lanjut: tindakLanjut,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true, id_rencana: rencana.id };
  });

  send(res, result, 201);
};

exports.catatanKonseling = async (req, res) => {
  const caseId = parseId(req.params.id);
  const kondisi = string(req.body?.kondisi_permasalahan, 'Kondisi permasalahan', 5000);
  const hasilAsesmen = string(req.body?.hasil_asesmen, 'Hasil asesmen', 5000);
  const ringkasan = string(req.body?.ringkasan_konseling, 'Ringkasan konseling', 5000);
  const tindakLanjut = string(req.body?.rencana_tindak_lanjut, 'Rencana tindak lanjut', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'SESI_KONSELING',
      waktu: new Date(),
      isi_internal: `Kondisi: ${kondisi}\nAsesmen: ${hasilAsesmen}\nRingkasan: ${ringkasan}\nTindak Lanjut: ${tindakLanjut}`,
      ringkasan_diizinkan: ringkasan,
      arahan_tindak_lanjut: tindakLanjut,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result, 201);
};

exports.tindakLanjutOrtu = async (req, res) => {
  const caseId = parseId(req.params.id);
  const hasil = string(req.body?.hasil_komunikasi, 'Hasil komunikasi', 5000);
  const tanggal = parseDate(req.body?.tanggal_komunikasi, 'Tanggal komunikasi');
  const bentuk = string(req.body?.bentuk_keterlibatan, 'Bentuk keterlibatan', 190);
  const tindakLanjut = string(req.body?.rencana_tindak_lanjut, 'Rencana tindak lanjut', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'KOMUNIKASI_ORANG_TUA',
      waktu: tanggal,
      isi_internal: `Bentuk: ${bentuk}\nHasil: ${hasil}\nTindak lanjut: ${tindakLanjut}`,
      ringkasan_diizinkan: `Keterlibatan Orang Tua (${bentuk}): ${hasil}`,
      arahan_tindak_lanjut: tindakLanjut,
      orang_tua_dilibatkan: true
    }, { transaction: t });

    return { success: true };
  });

  send(res, result, 201);
};

exports.pemantauan = async (req, res) => {
  const caseId = parseId(req.params.id);
  const keputusan = req.body?.keputusan;
  if (keputusan !== 'TIDAK_PERLU') throw invalid('Keputusan tidak valid.');

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PEMANTAUAN',
      waktu: new Date(),
      isi_internal: 'Evaluasi kemajuan: Kondisi siswa telah membaik dan stabil.',
      ringkasan_diizinkan: 'Pemantauan: Tidak diperlukan tindak lanjut tambahan.',
      hasil_keputusan: 'TIDAK_PERLU',
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

exports.tindakLanjutTambahan = async (req, res) => {
  const caseId = parseId(req.params.id);
  const catatan = string(req.body?.catatan, 'Catatan tindak lanjut tambahan', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PEMANTAUAN',
      waktu: new Date(),
      isi_internal: catatan,
      ringkasan_diizinkan: `Tindak Lanjut Tambahan: ${catatan}`,
      arahan_tindak_lanjut: catatan,
      hasil_keputusan: 'PERLU_TINDAK_LANJUT',
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

exports.eskalasi = async (req, res) => {
  const caseId = parseId(req.params.id);
  const pihakTujuan = string(req.body?.pihak_tujuan, 'Pihak tujuan', 190);
  const alasan = string(req.body?.alasan, 'Alasan eskalasi/rujukan', 5000);
  const hasilEvaluasi = string(req.body?.hasil_evaluasi, 'Hasil evaluasi', 5000);
  const informasi = string(req.body?.informasi_pendukung, 'Informasi pendukung', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!laporan) throw missing();

    let idPenanganan = laporan.id_penanganan_siswa;
    if (!idPenanganan) {
      const penanganan = await models.penanganan.create({
        id_siswa: laporan.id_siswa,
        id_guru_bk_penanggung_jawab: req.user.id,
        tanggal_dibuka: today(),
        sumber_pengajuan: 'LAPORAN_PELANGGARAN',
        alasan_pembukaan: alasan.slice(0, 190),
        status: 'DIRUJUK_ESKALASI',
        ringkasan_diizinkan: `Eskalasi ke ${pihakTujuan}`
      }, { transaction: t });
      idPenanganan = penanganan.id;
      await laporan.update({ id_penanganan_siswa: idPenanganan }, { transaction: t });
    } else {
      await models.penanganan.update(
        { status: 'DIRUJUK_ESKALASI' },
        { where: { id: idPenanganan }, transaction: t }
      );
    }

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan, idPenanganan),
      id_guru_pencatat: req.user.id,
      jenis: 'USULAN_ESKALASI',
      status_usulan: 'MENUNGGU',
      waktu: new Date(),
      isi_internal: `Tujuan: ${pihakTujuan}\nEvaluasi: ${hasilEvaluasi}\nInfo: ${informasi}`,
      ringkasan_diizinkan: `Alih Tangan Kasus / Eskalasi ke ${pihakTujuan}: ${alasan}`,
      alasan_keputusan: alasan,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

exports.tutupKasus = async (req, res) => {
  const caseId = parseId(req.params.id);
  const alasan = string(req.body?.alasan_penutupan, 'Alasan penutupan', 5000);
  const pendukung = string(req.body?.catatan_pendukung, 'Catatan pendukung', 5000);
  const catatanAkhir = string(req.body?.catatan_akhir, 'Catatan akhir', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!laporan) throw missing();

    if (laporan.id_penanganan_siswa) {
      await models.penanganan.update(
        { status: 'SELESAI_DITUTUP' },
        { where: { id: laporan.id_penanganan_siswa }, transaction: t }
      );
    }

    await laporan.update({
      status_tindak_lanjut: 'SELESAI'
    }, { transaction: t });

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PENUTUPAN_KASUS',
      waktu: new Date(),
      isi_internal: `Kriteria Keberhasilan: ${pendukung}\nCatatan Akhir: ${catatanAkhir}`,
      ringkasan_diizinkan: `Penutupan Kasus: ${alasan}`,
      alasan_keputusan: alasan,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

// ──────────────────────────────────────────
// WALI KELAS CONTROLLERS
// ──────────────────────────────────────────

async function checkWaliKelasAksesKasus(guruId, caseId) {
  const assignedClassIds = await getWaliKelasIds(guruId);
  const detail = await fetchCaseDetail(caseId);
  if (!assignedClassIds.includes(detail.id_kelas)) {
    throw forbidden('Anda bukan wali kelas dari siswa yang bersangkutan.');
  }
  return detail;
}

exports.daftarKasusWaliKelas = async (req, res) => {
  const assignedClassIds = await getWaliKelasIds(req.user.id);
  if (assignedClassIds.length === 0) {
    return send(res, []);
  }

  const allRows = await select(baseQuerySql());
  const filteredByClass = allRows.filter(r => assignedClassIds.includes(r.id_kelas));
  const filterStatus = req.query.status;
  const filtered = filterStatus ? filteredByClass.filter(r => r.status === filterStatus) : filteredByClass;
  send(res, filtered);
};

exports.detailKasusWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  const detail = await checkWaliKelasAksesKasus(req.user.id, caseId);
  send(res, detail);
};

exports.catatanPembinaanWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  await checkWaliKelasAksesKasus(req.user.id, caseId);

  const hasilPembinaan = string(req.body?.hasil_pembinaan, 'Hasil pembinaan', 5000);
  const tindakanDiberikan = string(req.body?.tindakan_diberikan, 'Tindakan yang diberikan', 5000);
  const tindakLanjut = string(req.body?.rencana_tindak_lanjut, 'Rencana tindak lanjut', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PEMBINAAN_WALI_KELAS',
      waktu: new Date(),
      isi_internal: `Tindakan: ${tindakanDiberikan}\nTindak lanjut: ${tindakLanjut}`,
      ringkasan_diizinkan: hasilPembinaan,
      arahan_tindak_lanjut: tindakLanjut,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result, 201);
};

exports.tindakLanjutOrtuWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  await checkWaliKelasAksesKasus(req.user.id, caseId);

  const hasil = string(req.body?.hasil_komunikasi, 'Hasil komunikasi', 5000);
  const tanggal = parseDate(req.body?.tanggal_komunikasi, 'Tanggal komunikasi');
  const bentuk = string(req.body?.bentuk_keterlibatan, 'Bentuk keterlibatan', 190);
  const tindakLanjut = string(req.body?.rencana_tindak_lanjut, 'Rencana tindak lanjut', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'KOMUNIKASI_ORANG_TUA',
      waktu: tanggal,
      isi_internal: `Bentuk: ${bentuk}\nHasil: ${hasil}\nTindak lanjut: ${tindakLanjut}`,
      ringkasan_diizinkan: `Keterlibatan Orang Tua (${bentuk}): ${hasil}`,
      arahan_tindak_lanjut: tindakLanjut,
      orang_tua_dilibatkan: true
    }, { transaction: t });

    return { success: true };
  });

  send(res, result, 201);
};

exports.pemantauanWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  await checkWaliKelasAksesKasus(req.user.id, caseId);

  const keputusan = req.body?.keputusan;
  if (keputusan !== 'TIDAK_PERLU') throw invalid('Keputusan tidak valid.');

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PEMANTAUAN',
      waktu: new Date(),
      isi_internal: 'Evaluasi perkembangan siswa di kelas: Kondisi membaik, tidak diperlukan tindakan khusus.',
      ringkasan_diizinkan: 'Pemantauan Wali Kelas: Tidak diperlukan tindak lanjut tambahan.',
      hasil_keputusan: 'TIDAK_PERLU',
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

exports.tindakLanjutTambahanWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  await checkWaliKelasAksesKasus(req.user.id, caseId);

  const catatan = string(req.body?.catatan, 'Catatan tindak lanjut tambahan', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: 'PEMANTAUAN',
      waktu: new Date(),
      isi_internal: catatan,
      ringkasan_diizinkan: `Tindak Lanjut Tambahan Wali Kelas: ${catatan}`,
      arahan_tindak_lanjut: catatan,
      hasil_keputusan: 'PERLU_TINDAK_LANJUT',
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};

exports.usulanWaliKelas = async (req, res) => {
  const caseId = parseId(req.params.id);
  await checkWaliKelasAksesKasus(req.user.id, caseId);

  const jenisUsulan = string(req.body?.jenis_usulan, 'Jenis usulan', 50);
  if (!['PENUTUPAN', 'ESKALASI'].includes(jenisUsulan)) {
    throw invalid('Jenis usulan harus PENUTUPAN atau ESKALASI.');
  }
  const alasan = string(req.body?.alasan, 'Alasan usulan', 5000);
  const catatanPendukung = string(req.body?.catatan_pendukung, 'Catatan pendukung', 5000);

  const result = await sequelize.transaction(async t => {
    const laporan = await models.laporan.findByPk(caseId, { transaction: t });
    if (!laporan) throw missing();

    // Sesuai aturan: Wali Kelas mengajukan usulan penutupan/eskalasi, status kasus TETAP AKTIF
    await models.riwayat.create({
      ...makeRiwayatOwner(laporan),
      id_guru_pencatat: req.user.id,
      jenis: jenisUsulan === 'PENUTUPAN' ? 'USULAN_PENUTUPAN' : 'USULAN_ESKALASI',
      status_usulan: 'MENUNGGU',
      waktu: new Date(),
      isi_internal: catatanPendukung,
      ringkasan_diizinkan: `Usulan ${jenisUsulan === 'PENUTUPAN' ? 'Penutupan Kasus' : 'Eskalasi / Rujukan'}: ${alasan}`,
      alasan_keputusan: alasan,
      orang_tua_dilibatkan: false
    }, { transaction: t });

    return { success: true };
  });

  send(res, result);
};
