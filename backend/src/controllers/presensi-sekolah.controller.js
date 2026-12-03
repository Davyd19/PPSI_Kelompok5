// Presensi sekolah utama (pagi & salat Zuhur) berbasis QR.
// Guru pertama yang membuka sesi membuat SATU QR untuk sesi itu (sekali per hari per jenis);
// kode yang ditampilkan berganti setiap 20 detik (anti-foto/sebar), sedangkan rahasia sesi tetap;
// waktu mulai/tutup WIB dapat diedit Guru/Guru BK selama sesi hari ini terbuka.
// Kedaluwarsa QR hanya menolak scan; input manual tetap tersedia sampai sesi ditutup.
// Bila pemindaian gagal, guru menginput manual dengan alasan wajib (berjejak).
const { createHash, createHmac, timingSafeEqual } = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const { sequelize, models } = require('../models');
const { today } = require('./auth.controller');
const audit = require('../utils/audit');
const fail = require('../utils/api-error');
const { id, string, invalid, missing } = require('./kesiswaan.controller').validation;

const zuhur = require('../utils/zuhur-attendance');
const TYPES = ['PAGI', 'ZUHUR'];
const DEFAULT_LIMIT = { PAGI: '07:15', ZUHUR: '12:45' };
const QR_PREFIX = 'SIMK-PRESENSI';
const {
  schedule, state: qrState, MINUTES: QR_MINUTES, ROTATE_SECONDS, step: qrStep, stepEnd,
  rotatingToken, acceptedStep
} = require('../utils/qr-window');
const MANUAL_STATUS = ['HADIR', 'IZIN', 'SAKIT', 'ALFA', 'PENGECUALIAN_SAH', 'TIDAK_SALAT'];
// Late records remain readable, but cannot be created by new attendance writes.
const FILTER_STATUS = [...MANUAL_STATUS, 'TERLAMBAT', 'BELUM_DIISI'];

const conflict = message => fail(409, 'STATE_CONFLICT', message);
const select = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { type: QueryTypes.SELECT, replacements, transaction });
const digest = token => createHash('sha256').update(token).digest('hex');
const wib = (day, hhmm) => new Date(`${day}T${hhmm}:00+07:00`);

function plain(row) {
  const { hash_token_qr, ...rest } = row.toJSON();
  return rest;
}
function qrSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw fail(503, 'AUTH_NOT_CONFIGURED', 'Konfigurasi autentikasi belum lengkap.');
  return secret;
}
// Penanda QR sesi (hanya hash-nya yang disimpan di hash_token_qr). Kode yang dipindai siswa
// adalah turunan berputar dari rahasia server + nomor periode 20 detik (lihat qr-window).
function qrToken(session) {
  return createHmac('sha256', qrSecret())
    .update(`presensi-qr:${session.id}:${session.tanggal}:${session.jenis_sesi}`)
    .digest('base64url');
}
function qrView(session) {
  const until = new Date(session.token_kedaluwarsa);
  const now = new Date();
  const n = qrStep(now);
  return {
    kode: `${QR_PREFIX}:${session.id}:${n}:${rotatingToken(qrSecret(), session, n)}`,
    interval_detik: ROTATE_SECONDS,
    kode_berganti_pada: stepEnd(n).toISOString(),
    jenis_sesi: session.jenis_sesi,
    tanggal: session.tanggal,
    berlaku_mulai: new Date(session.qr_aktif_mulai ?? session.waktu_buka).toISOString(),
    berlaku_sampai: until.toISOString(),
    waktu_server: now.toISOString(),
    status: qrState(session),
    aktif: qrState(session) === 'AKTIF',
    pilihan_menit: QR_MINUTES
  };
}
// Sesi aktif hari ini beserta hash QR-nya (scope bawaan menyembunyikan hash).
async function lockedQrSession(req, t) {
  const row = await models.sesi.unscoped().findByPk(id(req.params.id), { transaction: t, lock: t.LOCK.UPDATE });
  if (!row) throw missing();
  if (row.status !== 'AKTIF' || row.tanggal !== today() || !row.hash_token_qr) {
    throw conflict('Sesi sudah ditutup; QR tidak berlaku lagi.');
  }
  return row;
}

// Siswa yang wajib presensi pada sesi: siswa dengan riwayat kelas aktif pada tanggal sesi
// di tahun ajaran semester sesi (sama dengan dasar rekap Kesiswaan).
function rosterSql(extra = '') {
  return `SELECT ss.id AS id_sesi, s.id AS id_siswa, s.nama, s.nisn, s.nis, c.id AS id_kelas, c.nama AS kelas, c.tingkat,
    COALESCE(p.status_kehadiran,'BELUM_DIISI') AS status_kehadiran, p.metode, p.waktu_presensi,
    p.keterangan, g.nama AS pencatat
    FROM sesi_presensi_sekolah ss
    JOIN semester sm ON sm.id=ss.id_semester
    JOIN kelas c ON c.id_tahun_ajaran=sm.id_tahun_ajaran
    JOIN riwayat_kelas_siswa r ON r.id_kelas=c.id AND r.tanggal_mulai<=ss.tanggal
      AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai>=ss.tanggal)
    JOIN siswa s ON s.id=r.id_siswa
    LEFT JOIN presensi_sekolah p ON p.id_sesi_presensi_sekolah=ss.id AND p.id_siswa=s.id
    LEFT JOIN guru g ON g.id=p.id_guru_pencatat
    WHERE ss.id IN (:sessions) AND ${zuhur.eligibility('ss','s.id')} ${extra}`;
}
async function summaries(ids, transaction) {
  const result = Object.fromEntries(ids.map(i => [i, { total: 0, ...Object.fromEntries(FILTER_STATUS.map(s => [s, 0])) }]));
  if (!ids.length) return result;
  const rows = await select(`SELECT id_sesi, status_kehadiran, COUNT(*) AS total FROM (${rosterSql()}) x
    GROUP BY id_sesi, status_kehadiran`, { sessions: ids }, transaction);
  for (const r of rows) {
    result[r.id_sesi][r.status_kehadiran] = Number(r.total);
    result[r.id_sesi].total += Number(r.total);
  }
  return result;
}
async function sessionView(row, user, transaction) {
  const data = plain(row);
  const [opener] = await select('SELECT nama FROM guru WHERE id=:id', { id: data.id_guru_pembuka }, transaction);
  return {
    ...data,
    guru_pembuka: opener?.nama ?? null,
    milik_saya: data.id_guru_pembuka === user.id,
    ringkasan: (await summaries([data.id], transaction))[data.id]
  };
}
async function lockedSession(req, t) {
  const row = await models.sesi.findByPk(id(req.params.id), { transaction: t, lock: t.LOCK.UPDATE });
  if (!row) throw missing();
  return row;
}

// GET /guru/presensi/sesi — sesi hari ini (PAGI & ZUHUR) beserta ringkasannya.
exports.todaySessions = async (req, res) => {
  const day = today();
  const [semester, rows] = await Promise.all([
    models.semester.findOne({ where: { tanggal_mulai: { [Op.lte]: day }, tanggal_selesai: { [Op.gte]: day } } }),
    models.sesi.findAll({ where: { tanggal: day }, order: [['jenis_sesi', 'ASC'], ['id', 'ASC']] })
  ]);
  const counts = await summaries(rows.map(r => r.id));
  const openers = rows.length ? await select('SELECT id, nama FROM guru WHERE id IN (:ids)', { ids: rows.map(r => r.id_guru_pembuka) }) : [];
  const names = Object.fromEntries(openers.map(o => [o.id, o.nama]));
  res.json({ data: {
    tanggal: day,
    semester: semester ? { id: semester.id, nama: semester.nama } : null,
    batas_bawaan: DEFAULT_LIMIT,
    sesi: rows.map(r => ({ ...plain(r), guru_pembuka: names[r.id_guru_pembuka] ?? null,
      milik_saya: r.id_guru_pembuka === req.user.id, ringkasan: counts[r.id] }))
  } });
};

// POST /guru/presensi/sesi — membuka sesi presensi sekolah hari ini.
exports.open = async (req, res) => {
  const type = req.body?.jenis_sesi;
  if (!TYPES.includes(type)) throw invalid('Jenis sesi harus PAGI atau ZUHUR.');
  const limit = req.body?.batas_tepat_waktu ?? DEFAULT_LIMIT[type];
  if (typeof limit !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(limit)) throw invalid('Batas tepat waktu harus berformat JJ:MM (WIB).');
  const day = today();
  const window = schedule(req.body, day);
  const result = await sequelize.transaction(async t => {
    // Kunci semester agar dua guru tidak membuka sesi yang sama bersamaan.
    const semester = await models.semester.findOne({
      where: { tanggal_mulai: { [Op.lte]: day }, tanggal_selesai: { [Op.gte]: day } },
      transaction: t, lock: t.LOCK.UPDATE
    });
    if (!semester) throw conflict('Belum ada semester yang berlaku hari ini.');
    // QR tiap sesi hanya dibuat sekali sehari (dijamin juga oleh unique index tanggal+jenis).
    const existing = await models.sesi.findOne({ where: { tanggal: day, jenis_sesi: type }, transaction: t });
    if (existing) {
      const [opener] = await select('SELECT nama FROM guru WHERE id=:id', { id: existing.id_guru_pembuka }, t);
      const label = type === 'PAGI' ? 'Presensi pagi' : 'Presensi Zuhur';
      throw conflict(existing.id_guru_pembuka === req.user.id
        ? `${label} hari ini sudah Anda buat. QR tidak dapat dibuat ulang.`
        : `QR ${label.toLowerCase()} hari ini sudah dibuat oleh ${opener?.nama ?? 'guru lain'}.`);
    }
    const row = await models.sesi.create({
      id_semester: semester.id, id_guru_pembuka: req.user.id, jenis_sesi: type, tanggal: day,
      aturan_zuhur_baru: type === 'ZUHUR', waktu_buka: new Date(), waktu_tutup: null, batas_tepat_waktu: wib(day, limit), status: 'AKTIF',
      hash_token_qr: null, token_kedaluwarsa: null
    }, { transaction: t });
    await row.update({ ...window, hash_token_qr: digest(qrToken(row)) }, { transaction: t });
    await zuhur.snapshot(row,t);
    if(type==='ZUHUR'&&!await models.peserta_zuhur.count({where:{id_sesi_presensi_sekolah:row.id},transaction:t}))throw conflict('Tidak ada peserta Muslim. Lengkapi agama dan kelas siswa melalui Admin sebelum membuka Zuhur.');
    await audit(req, 'sesi', row.id, null, plain(row), 'BUKA_SESI_PRESENSI', t);
    return { sesi: await sessionView(row, req.user, t), qr: qrView(row) };
  });
  res.status(201).json({ data: result });
};

// GET /guru/presensi/sesi/:id/qr — menampilkan ULANG QR yang sudah dibuat (tidak membuat baru).
// QR yang sama boleh ditampilkan guru mana pun karena memang dibagikan ke seluruh siswa.
exports.qr = async (req, res) => {
  const row = await models.sesi.unscoped().findByPk(id(req.params.id));
  if (!row) throw missing();
  if (row.status !== 'AKTIF' || row.tanggal !== today() || !row.hash_token_qr) {
    throw conflict('Sesi sudah ditutup; QR tidak berlaku lagi.');
  }
  res.set('Cache-Control', 'no-store').json({ data: qrView(row) });
};

// POST /guru/presensi/sesi/:id/qr/tutup — menutup masa berlaku QR lebih awal secara manual.
// Sesi tetap AKTIF sehingga guru masih dapat menginput presensi manual.
exports.closeQr = async (req, res) => {
  const result = await sequelize.transaction(async t => {
    const row = await lockedQrSession(req, t);
    if (qrState(row) !== 'AKTIF') throw conflict('QR belum aktif atau sudah berakhir. Gunakan Ubah Jadwal QR.');
    const before = plain(row);
    await row.update({ token_kedaluwarsa: new Date() }, { transaction: t });
    await zuhur.finalize(row,t,new Date(),true);
    await audit(req, 'sesi', row.id, before, plain(row), 'TUTUP_QR_PRESENSI', t);
    return qrView(row);
  });
  res.set('Cache-Control', 'no-store').json({ data: result });
};

// POST /guru/presensi/sesi/:id/qr/berlaku — atur ulang waktu berlaku QR yang SAMA
// (memperpanjang atau mengaktifkan lagi), tanpa membuat QR baru.
exports.extendQr = async (req, res) => {
  const result = await sequelize.transaction(async t => {
    const row = await lockedQrSession(req, t);
    const before = plain(row);
    await zuhur.finalize(row,t);
    await row.update({...schedule(req.body, row.tanggal),zuhur_finalisasi_pada:null}, { transaction: t });
    await audit(req, 'sesi', row.id, before, plain(row), 'ATUR_BERLAKU_QR_PRESENSI', t);
    return qrView(row);
  });
  res.set('Cache-Control', 'no-store').json({ data: result });
};

// POST /guru/presensi/sesi/:id/tutup
exports.close = async (req, res) => {
  const result = await sequelize.transaction(async t => {
    const row = await lockedSession(req, t);
    if (row.status !== 'AKTIF') throw conflict('Sesi sudah ditutup.');
    const before = plain(row);
    await zuhur.finalize(row,t,new Date(),true);
    await row.update({ status: 'DITUTUP', waktu_tutup: new Date(), hash_token_qr: null, token_kedaluwarsa: null }, { transaction: t });
    await audit(req, 'sesi', row.id, before, plain(row), 'TUTUP_SESI_PRESENSI', t);
    return sessionView(row, req.user, t);
  });
  res.json({ data: result });
};

// GET /guru/presensi/sesi/:id/kelas — daftar kelas peserta sesi beserta jumlah yang belum tercatat.
exports.classes = async (req, res) => {
  const row = await models.sesi.findByPk(id(req.params.id));
  if (!row) throw missing();
  const rows = await select(`SELECT id_kelas, kelas, COUNT(*) AS total,
      SUM(status_kehadiran='BELUM_DIISI') AS belum_diisi
    FROM (${rosterSql()}) x GROUP BY id_kelas, kelas ORDER BY kelas`, { sessions: [row.id] });
  res.json({ data: rows.map(r => ({ ...r, total: Number(r.total), belum_diisi: Number(r.belum_diisi) })) });
};

// GET /guru/presensi/sesi/:id/siswa?kelas=&q=&status=&page=
// Dengan filter kelas, seluruh siswa kelas dikembalikan sekaligus (maks. 200).
exports.students = async (req, res) => {
  const row = await models.sesi.findByPk(id(req.params.id));
  if (!row) throw missing();
  const q = string(req.query.q, 'Pencarian', 100, true);
  const status = req.query.status || null;
  if (status && !FILTER_STATUS.includes(status)) throw invalid('Status tidak valid.');
  const kelas = req.query.kelas === undefined ? null : id(req.query.kelas);
  const page = req.query.page === undefined ? 1 : id(req.query.page);
  const size = kelas ? 200 : 50;
  const filters = { sessions: [row.id], q: q ? `%${q}%` : null, status, kelas, size, offset: (page - 1) * size };
  const sql = rosterSql(`AND (:q IS NULL OR s.nama LIKE :q OR s.nisn LIKE :q OR c.nama LIKE :q)
    AND (:kelas IS NULL OR c.id=:kelas)
    AND (:status IS NULL OR COALESCE(p.status_kehadiran,'BELUM_DIISI')=:status)`);
  const [rows, [{ total }]] = await Promise.all([
    select(sql + ' ORDER BY c.nama, s.nama, s.id LIMIT :size OFFSET :offset', filters),
    select(`SELECT COUNT(*) AS total FROM (${sql}) x`, filters)
  ]);
  res.json({ data: rows, meta: { total: Number(total), page, page_size: size } });
};

// POST /guru/presensi/sesi/:id/manual-kelas — input manual massal satu kelas.
// Body: { id_kelas, alasan?, entri: [{ id_siswa, status_kehadiran, alasan? }] }. Alasan per siswa
// diutamakan; `alasan` di luar entri menjadi alasan umum untuk baris yang kosong. Semua entri
// disimpan atau tidak sama sekali; tiap baris mencatat guru pencatat, waktu, alasan, dan audit.
exports.manualBatch = async (req, res) => {
  const classId = id(req.body?.id_kelas);
  const common = string(req.body?.alasan, 'Alasan umum', 191, true);
  const entries = req.body?.entri;
  if (!Array.isArray(entries) || !entries.length || entries.length > 200) throw invalid('Isi presensi minimal satu siswa (maks. 200).');
  const parsed = entries.map(e => {
    if (!MANUAL_STATUS.includes(e?.status_kehadiran)) throw invalid('Status kehadiran tidak valid.');
    const reason = string(e?.alasan, 'Alasan siswa', 191, true) ?? common;
    if (!reason || reason.length < 5) throw invalid('Setiap siswa wajib memiliki alasan minimal 5 karakter.');
    return { studentId: id(e?.id_siswa), status: e.status_kehadiran, reason };
  });
  if (new Set(parsed.map(e => e.studentId)).size !== parsed.length) throw invalid('Siswa yang sama dikirim lebih dari sekali.');
  const saved = await sequelize.transaction(async t => {
    const session = await lockedSession(req, t);
    if (session.status !== 'AKTIF') throw conflict('Sesi sudah ditutup. Gunakan fitur Ubah Presensi.');
    if (session.jenis_sesi !== 'ZUHUR' && parsed.some(e => ['PENGECUALIAN_SAH','TIDAK_SALAT'].includes(e.status))) throw invalid('Pengecualian sah hanya untuk sesi Zuhur.');
    const roster = await select(rosterSql('AND c.id=:kelas AND s.id IN (:students)'),
      { sessions: [session.id], kelas: classId, students: parsed.map(e => e.studentId) }, t);
    const byId = new Map(roster.map(r => [r.id_siswa, r]));
    if (parsed.some(e => !byId.has(e.studentId))) throw invalid('Ada siswa yang tidak terdaftar di kelas ini untuk sesi ini.');
    const recorded = parsed.filter(e => byId.get(e.studentId).status_kehadiran !== 'BELUM_DIISI');
    if (recorded.length) {
      throw conflict('Presensi sudah tercatat untuk: ' + recorded.map(e => byId.get(e.studentId).nama).join(', ') +
        '. Muat ulang daftar; perubahan gunakan fitur Ubah Presensi.');
    }
    const now = new Date();
    const rows = [];
    for (const e of parsed) {
      const row = await models.presensi.create({
        id_sesi_presensi_sekolah: session.id, id_siswa: e.studentId, id_guru_pencatat: req.user.id,
        status_kehadiran: e.status, waktu_presensi: now, metode: 'MANUAL', keterangan: e.reason
      }, { transaction: t });
      await audit({ user: req.user, body: { alasan_tindakan: e.reason } }, 'presensi', row.id, null, row.toJSON(),
        'INPUT_MANUAL_PRESENSI', t);
      rows.push({ id: row.id, id_siswa: e.studentId, status_kehadiran: e.status });
    }
    return rows;
  });
  res.status(201).json({ data: saved });
};

// POST /guru/presensi/sesi/:id/manual — input manual berjejak bila pemindaian gagal.
exports.manual = async (req, res) => {
  const studentId = id(req.body?.id_siswa);
  const status = req.body?.status_kehadiran;
  if (!MANUAL_STATUS.includes(status)) throw invalid('Status kehadiran tidak valid.');
  const reason = string(req.body?.alasan, 'Alasan input manual', 191);
  if (reason.length < 5) throw invalid('Alasan input manual minimal 5 karakter.');
  const saved = await sequelize.transaction(async t => {
    const session = await lockedSession(req, t);
    if (session.status !== 'AKTIF') throw conflict('Sesi sudah ditutup. Gunakan fitur Ubah Presensi.');
    if (['PENGECUALIAN_SAH','TIDAK_SALAT'].includes(status) && session.jenis_sesi !== 'ZUHUR') throw invalid('Pengecualian sah hanya untuk sesi Zuhur.');
    const [enrolled] = await select(rosterSql('AND s.id=:student'), { sessions: [session.id], student: studentId }, t);
    if (!enrolled) throw invalid('Siswa tidak terdaftar di kelas aktif untuk sesi ini.');
    if (enrolled.status_kehadiran !== 'BELUM_DIISI') {
      throw conflict(`Presensi siswa sudah tercatat (${enrolled.status_kehadiran}). Gunakan fitur Ubah Presensi.`);
    }
    const row = await models.presensi.create({
      id_sesi_presensi_sekolah: session.id, id_siswa: studentId, id_guru_pencatat: req.user.id,
      status_kehadiran: status, waktu_presensi: new Date(), metode: 'MANUAL', keterangan: reason
    }, { transaction: t });
    await audit({ user: req.user, body: { alasan_tindakan: reason } }, 'presensi', row.id, null, row.toJSON(),
      'INPUT_MANUAL_PRESENSI', t);
    return row;
  });
  res.status(201).json({ data: saved });
};

// POST /guru/presensi/sesi/:id/koreksi — use case "Mengubah Presensi".
// Guru mengoreksi status presensi siswa yang sudah tercatat (mis. mengantisipasi kecurangan
// pemindaian QR), atau mengisi presensi yang belum tercatat pada sesi yang sudah ditutup.
// Body: { id_siswa, status_kehadiran, alasan }. Alasan wajib; nilai lama & baru tercatat di audit.
exports.correct = async (req, res) => {
  const studentId = id(req.body?.id_siswa);
  const status = req.body?.status_kehadiran;
  if (!MANUAL_STATUS.includes(status)) throw invalid('Status kehadiran tidak valid.');
  const reason = string(req.body?.alasan, 'Alasan perubahan', 191);
  if (reason.length < 5) throw invalid('Alasan perubahan minimal 5 karakter.');
  const saved = await sequelize.transaction(async t => {
    const session = await lockedSession(req, t);
    if (session.tanggal > today()) throw invalid('Sesi belum berlangsung.');
    if (['PENGECUALIAN_SAH','TIDAK_SALAT'].includes(status) && session.jenis_sesi !== 'ZUHUR') throw invalid('Pengecualian sah hanya untuk sesi Zuhur.');
    const [enrolled] = await select(rosterSql('AND s.id=:student'), { sessions: [session.id], student: studentId }, t);
    if (!enrolled) throw invalid('Siswa tidak terdaftar di kelas aktif untuk sesi ini.');
    const row = await models.presensi.findOne({
      where: { id_sesi_presensi_sekolah: session.id, id_siswa: studentId },
      transaction: t, lock: t.LOCK.UPDATE
    });
    const auditReq = { user: req.user, body: { alasan_tindakan: reason } };
    if (!row) {
      if (session.status === 'AKTIF') {
        throw conflict('Presensi siswa belum tercatat dan sesi masih dibuka. Gunakan Input Manual.');
      }
      const created = await models.presensi.create({
        id_sesi_presensi_sekolah: session.id, id_siswa: studentId, id_guru_pencatat: req.user.id,
        status_kehadiran: status, waktu_presensi: new Date(), metode: 'MANUAL', keterangan: reason
      }, { transaction: t });
      await audit(auditReq, 'presensi', created.id, null, created.toJSON(), 'UBAH_PRESENSI', t);
      return { id: created.id, status_sebelum: 'BELUM_DIISI', status_kehadiran: status };
    }
    if (row.status_kehadiran === status) throw invalid('Status kehadiran sama dengan sebelumnya.');
    const before = row.toJSON();
    // Waktu & metode presensi asli dipertahankan sebagai jejak; pencatat menjadi guru pengoreksi.
    await row.update({ status_kehadiran: status, keterangan: reason, id_guru_pencatat: req.user.id }, { transaction: t });
    await audit(auditReq, 'presensi', row.id, before, row.toJSON(), 'UBAH_PRESENSI', t);
    return { id: row.id, status_sebelum: before.status_kehadiran, status_kehadiran: status };
  });
  res.json({ data: saved });
};

// POST /student/presensi/scan — QR sekolah berputar tiap 20 detik; server menerima kode periode
// sekarang dan satu periode sebelumnya, serta memeriksa jendela waktu QR.
exports.scan = async (req, res) => {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'siswa') {
    throw fail(403, 'FORBIDDEN', 'Pemindaian presensi hanya untuk siswa.');
  }
  const match = typeof req.body?.kode === 'string'
    ? new RegExp(`^${QR_PREFIX}:(\\d{1,10}):(\\d{1,15}):([A-Za-z0-9_-]{43})$`).exec(req.body.kode.trim()) : null;
  const rejected = () => fail(422, 'QR_INVALID',
    'QR tidak valid, sudah berganti, belum aktif, sudah berakhir, atau sesi sudah ditutup. Pindai QR terbaru di layar Guru.');
  if (!match) throw rejected();
  const n = Number(match[2]);
  const saved = await sequelize.transaction(async t => {
    const session = await models.sesi.unscoped().findByPk(Number(match[1]), { transaction: t, lock: t.LOCK.UPDATE });
    const now = new Date();
    if (!session || session.status !== 'AKTIF' || session.tanggal !== today() || !session.hash_token_qr ||
      qrState(session, now) !== 'AKTIF' || !acceptedStep(n, now)) throw rejected();
    const expected = Buffer.from(rotatingToken(qrSecret(), session, n));
    const actual = Buffer.from(match[3]);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw rejected();
    const [enrolled] = await select(rosterSql("AND s.id=:student AND s.status_siswa='AKTIF'"),
      { sessions: [session.id], student: req.user.id }, t);
    if (!enrolled) {
      const student=await models.siswa.findByPk(req.user.id,{transaction:t});
      const message=session.jenis_sesi==='ZUHUR'?!student.agama?'Data agama belum lengkap. Hubungi Admin.':student.agama!=='ISLAM'?'Anda tidak wajib mengikuti presensi Salat Zuhur.':'Anda belum masuk peserta sesi. Minta guru memperbarui peserta selama QR masih dibuka.':'Anda belum terdaftar dalam kelas peserta sesi ini.';
      throw fail(403,'NOT_ENROLLED',message);
    }
    if (enrolled.status_kehadiran !== 'BELUM_DIISI' && !(enrolled.status_kehadiran==='TIDAK_SALAT' && enrolled.metode==='OTOMATIS_ZUHUR' && !enrolled.pencatat)) throw conflict('Presensi Anda untuk sesi ini sudah tercatat.');
    const status = 'HADIR';
    const old=await models.presensi.findOne({where:{id_sesi_presensi_sekolah:session.id,id_siswa:req.user.id},transaction:t});
    const before=old?.toJSON()||null;
    const values={id_sesi_presensi_sekolah:session.id,id_siswa:req.user.id,id_guru_pencatat:null,status_kehadiran:status,waktu_presensi:now,metode:'QR',keterangan:null};
    const row=old?await old.update(values,{transaction:t}):await models.presensi.create(values,{transaction:t});
    await audit(req, 'presensi', row.id, before, row.toJSON(), 'PRESENSI_QR', t);
    return { id: row.id, jenis_sesi: session.jenis_sesi, status_kehadiran: status, waktu_presensi: now };
  });
  res.status(201).json({ data: saved });
};

exports.zuhurReadiness=async(req,res)=>{const day=today();const semester=await models.semester.findOne({where:{tanggal_mulai:{[Op.lte]:day},tanggal_selesai:{[Op.gte]:day}}});res.json({data:semester?await zuhur.readiness(day,semester.id):{eligible:0,incomplete:0,total:0}});};
exports.refreshParticipants=async(req,res)=>{
 const result=await sequelize.transaction(async t=>{const session=await lockedQrSession(req,t);if(session.jenis_sesi!=='ZUHUR'||!session.aturan_zuhur_baru||qrState(session)==='BERAKHIR')throw conflict('Peserta hanya dapat diperbarui pada sesi Zuhur baru yang jendela QR-nya belum berakhir.');
 const before=await models.peserta_zuhur.count({where:{id_sesi_presensi_sekolah:session.id},transaction:t});await zuhur.snapshot(session,t);const after=await models.peserta_zuhur.count({where:{id_sesi_presensi_sekolah:session.id},transaction:t});await audit(req,'sesi',session.id,{jumlah_peserta:before},{jumlah_peserta:after},'PERBARUI_PESERTA_ZUHUR',t);return{added:after-before,total:after};});res.json({data:result});
};
exports.activity=async(req,res)=>{
 const sessionId=id(req.params.id),page=req.query.page?id(req.query.page):1;if(page>100000)throw invalid('Halaman tidak sah.');if(!await models.sesi.findByPk(sessionId))throw missing();
 const filters={session:sessionId,kelas:req.query.kelas?id(req.query.kelas):null,status:req.query.status||null,offset:(page-1)*20};if(filters.status&&!FILTER_STATUS.includes(filters.status))throw invalid('Status tidak sah.');
 const sql="FROM audit_perubahan a JOIN presensi_sekolah p ON a.identitas_data=CAST(p.id AS CHAR) JOIN siswa s ON s.id=p.id_siswa JOIN sesi_presensi_sekolah ss ON ss.id=p.id_sesi_presensi_sekolah LEFT JOIN riwayat_kelas_siswa r ON r.id_siswa=s.id AND r.tanggal_mulai<=ss.tanggal AND (r.tanggal_selesai IS NULL OR r.tanggal_selesai>=ss.tanggal) LEFT JOIN kelas c ON c.id=r.id_kelas WHERE a.nama_tabel='presensi_sekolah' AND ss.id=:session AND (:kelas IS NULL OR c.id=:kelas)";
 const projection="SELECT a.id,s.nama,c.nama AS kelas,a.waktu,a.jenis_tindakan AS sumber,COALESCE((SELECT d.nilai_sesudah FROM detail_audit_perubahan d WHERE d.id_audit_perubahan=a.id AND d.nama_atribut='status_kehadiran' LIMIT 1),p.status_kehadiran) AS status "+sql;
 const base=' FROM ('+projection+') activity WHERE (:status IS NULL OR status=:status)';const items=await select('SELECT *'+base+' ORDER BY waktu DESC,id DESC LIMIT 20 OFFSET :offset',filters);const [total]=await select('SELECT COUNT(*) total'+base,filters);res.json({data:items,meta:{page,total:Number(total.total),limit:20}});
};
