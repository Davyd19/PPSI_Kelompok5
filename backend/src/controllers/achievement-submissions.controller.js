const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');
const { models, sequelize } = require('../models');
const { today } = require('./auth.controller');
const { id, date, string, invalid, missing } = require('./kesiswaan.controller').validation;
const fail = require('../utils/api-error');
const audit = require('../utils/audit');
const root = path.resolve(process.env.PRESTASI_UPLOAD_DIR || path.join(__dirname, '../../storage/prestasi'));
const editable = ['judul', 'tanggal', 'deskripsi', 'tingkat_prestasi', 'hasil_prestasi'];
const levels = ['SEKOLAH', 'KECAMATAN', 'KOTA', 'PROVINSI', 'NASIONAL', 'INTERNASIONAL'];
const statuses = ['DRAF', 'MENUNGGU', 'DITERIMA', 'DITOLAK'];
const conflict = message => fail(409, 'STATE_CONFLICT', message);
const opts = t => ({ transaction: t, lock: t.LOCK.UPDATE });

function studentGuard(req) {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'siswa') throw fail(403, 'FORBIDDEN', 'Pengajuan hanya tersedia untuk siswa melalui mobile.');
}
function staffGuard(req) {
  const permittedSurface = req.authPlatform === 'web' ||
    (req.authPlatform === 'mobile' && req.kesiswaanMobileScope === true);
  if (!permittedSurface || req.user.kind !== 'guru' || !req.user.available_roles.includes('KESISWAAN')) throw fail(403, 'FORBIDDEN', 'Pemeriksaan hanya tersedia untuk Kesiswaan.');
}
function bodyKeys(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !allowed.includes(k))) throw invalid('Atribut pengajuan tidak dapat diubah.');
}
function data(body) {
  const values = { judul: string(body.judul, 'Judul', 191), tanggal: date(body.tanggal, 'Tanggal prestasi'),
    deskripsi: string(body.deskripsi, 'Deskripsi', 16000, true), tingkat_prestasi: string(body.tingkat_prestasi, 'Tingkat', 191), hasil_prestasi: string(body.hasil_prestasi, 'Hasil prestasi', 191) };
  if (!levels.includes(values.tingkat_prestasi) || values.tanggal > today()) throw invalid('Tingkat atau tanggal prestasi tidak valid.');
  return values;
}
async function activeStudent(studentId, t) {
  const student = await models.siswa.findByPk(studentId, opts(t));
  if (!student || student.status_akun !== 'AKTIF' || student.status_siswa !== 'AKTIF') throw fail(403, 'FORBIDDEN', 'Akun siswa tidak aktif.');
  return student;
}
async function own(req, t) {
  studentGuard(req);
  const row = await models.pengajuan_prestasi.findOne({ where: { id: id(req.params.id), id_siswa: req.user.id }, ...(t ? opts(t) : {}) });
  if (!row) throw missing();
  return row;
}
function draft(row) { if (row.status !== 'DRAF') throw conflict('Pengajuan sudah dikirim dan tidak dapat diubah.'); }
function dto(row) {
  return { ...Object.fromEntries(['id', ...editable, 'status', 'waktu_dibuat', 'waktu_diajukan', 'waktu_keputusan', 'catatan_keputusan', 'id_portofolio', 'nama_berkas', 'jenis_berkas'].map(k => [k, row[k]])),
    has_attachment: Boolean(row.lokasi_berkas), siswa: row.siswa ? { id: row.siswa.id, nama: row.siswa.nama, nisn: row.siswa.nisn } : undefined,
    pemeriksa: row.guru_pemeriksa ? { id: row.guru_pemeriksa.id, nama: row.guru_pemeriksa.nama } : null };
}
const includes = [{ model: models.siswa, as: 'siswa', attributes: ['id', 'nama', 'nisn'] }, { model: models.guru, as: 'guru_pemeriksa', attributes: ['id', 'nama'] }];
async function list(req, res, staff) {
  if (staff) staffGuard(req); else studentGuard(req);
  const page = req.query.page === undefined ? 1 : id(req.query.page);
  if (page > 100000) throw invalid('Halaman tidak valid.');
  const where = staff ? { status: { [Op.ne]: 'DRAF' } } : { id_siswa: req.user.id };
  if (req.query.status) {
    if (!statuses.includes(req.query.status) || staff && req.query.status === 'DRAF') throw invalid('Status tidak valid.');
    where.status = req.query.status;
  }
  const q = string(req.query.q, 'Pencarian', 100, true);
  if (q) {
    const pattern = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
    where[Op.or] = [{ judul: { [Op.like]: pattern } }, ...(staff ? [{ '$siswa.nama$': { [Op.like]: pattern } }, { '$siswa.nisn$': { [Op.like]: pattern } }] : [])];
  }
  const result = await models.pengajuan_prestasi.findAndCountAll({ where, include: includes, order: [['id', 'DESC']], limit: 25, offset: (page - 1) * 25 });
  res.set('Cache-Control', 'no-store').json({ data: result.rows.map(dto), meta: { total: result.count, page, page_size: 25 } });
}
exports.studentList = (req, res) => list(req, res, false);
exports.staffList = (req, res) => list(req, res, true);
exports.studentDetail = async (req, res) => res.set('Cache-Control', 'no-store').json({ data: dto(await own(req)) });
async function staffRow(req) {
  staffGuard(req);
  const row = await models.pengajuan_prestasi.findOne({ where: { id: id(req.params.id), status: { [Op.ne]: 'DRAF' } }, include: includes });
  if (!row) throw missing();
  return row;
}
exports.staffDetail = async (req, res) => res.set('Cache-Control', 'no-store').json({ data: dto(await staffRow(req)) });
exports.create = async (req, res) => {
  studentGuard(req); bodyKeys(req.body, [...editable, 'client_request_id']);
  if (typeof req.body.client_request_id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(req.body.client_request_id)) throw invalid('Identitas permintaan tidak valid.');
  const values = data(req.body);
  const row = await sequelize.transaction(async t => {
    await activeStudent(req.user.id, t);
    const existing = await models.pengajuan_prestasi.findOne({ where: { id_siswa: req.user.id, client_request_id: req.body.client_request_id }, transaction: t });
    if (existing) return existing;
    const row = await models.pengajuan_prestasi.create({ ...values, id_siswa: req.user.id, client_request_id: req.body.client_request_id, status: 'DRAF', waktu_dibuat: new Date() }, { transaction: t });
    await audit(req, 'pengajuan_prestasi', row.id, null, { ...values, status: 'DRAF' }, 'BUAT_PENGAJUAN_PRESTASI', t);
    return row;
  });
  res.status(201).set('Cache-Control', 'no-store').json({ data: dto(row) });
};
exports.update = async (req, res) => {
  studentGuard(req); bodyKeys(req.body, editable);
  const row = await sequelize.transaction(async t => {
    await activeStudent(req.user.id, t); const row = await own(req, t); draft(row);
    const values = data({ ...row.toJSON(), ...req.body }), before = Object.fromEntries(editable.map(k => [k, row[k]]));
    await row.update(values, { transaction: t });
    await audit(req, 'pengajuan_prestasi', row.id, before, values, 'UBAH_PENGAJUAN_PRESTASI', t); return row;
  });
  res.set('Cache-Control', 'no-store').json({ data: dto(row) });
};
exports.upload = async (req, res) => {
  const reference = await own(req); draft(reference);
  if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > 5 * 1024 * 1024) throw invalid('Bukti wajib JPEG/PNG maksimal 5 MB.');
  let buffer;
  try {
    const image = require('sharp')(req.body, { limitInputPixels: 16000000, animated: false }), meta = await image.metadata();
    if (!['jpeg', 'png'].includes(meta.format) || (meta.pages || 1) > 1) throw Error('image');
    buffer = await image.rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    if (buffer.length > 5 * 1024 * 1024) throw Error('size');
  } catch { throw invalid('Bukti wajib gambar JPEG/PNG satu halaman yang valid, maksimal 16 juta piksel.'); }
  const name = randomUUID(); await fs.mkdir(root, { recursive: true }); await fs.writeFile(path.join(root, name), buffer, { flag: 'wx', mode: 0o600 });
  let old, row;
  try {
    row = await sequelize.transaction(async t => {
      await activeStudent(req.user.id, t); const row = await own(req, t); draft(row); old = row.lokasi_berkas;
      await row.update({ nama_berkas: 'Bukti_Prestasi.jpg', lokasi_berkas: name, jenis_berkas: 'image/jpeg', waktu_unggah: new Date() }, { transaction: t });
      await audit(req, 'pengajuan_prestasi', row.id, null, { nama_berkas: row.nama_berkas }, 'UNGGAH_BUKTI_PENGAJUAN', t); return row;
    });
  } catch (error) { await fs.unlink(path.join(root, name)).catch(() => {}); throw error; }
  if (old && /^[a-f0-9-]{36}$/.test(old)) await fs.unlink(path.join(root, old)).catch(() => {});
  res.set('Cache-Control', 'no-store').json({ data: dto(row) });
};
exports.submit = async (req, res) => {
  studentGuard(req); bodyKeys(req.body || {}, []);
  const row = await sequelize.transaction(async t => {
    await activeStudent(req.user.id, t); const row = await own(req, t);
    if (row.status !== 'DRAF') return row; // retry of the same submission never creates another record
    data(row.toJSON());
    if (!row.lokasi_berkas) throw invalid('Unggah satu foto bukti sebelum mengirim.');
    await fs.access(path.join(root, row.lokasi_berkas)).catch(() => { throw invalid('Bukti belum tersedia. Unggah kembali pada draf ini.'); });
    await row.update({ status: 'MENUNGGU', waktu_diajukan: new Date() }, { transaction: t });
    await audit(req, 'pengajuan_prestasi', row.id, { status: 'DRAF' }, { status: 'MENUNGGU' }, 'KIRIM_PENGAJUAN_PRESTASI', t); return row;
  });
  res.set('Cache-Control', 'no-store').json({ data: dto(row) });
};
async function download(req, res, next, staff) {
  const row = staff ? await staffRow(req) : await own(req);
  if (!row.lokasi_berkas || !/^[a-f0-9-]{36}$/.test(row.lokasi_berkas)) throw missing();
  res.set('Cache-Control', 'private,no-store').set('X-Content-Type-Options', 'nosniff').download(path.join(root, row.lokasi_berkas), row.nama_berkas, error => { if (error) next(error); });
}
exports.studentAttachment = (req, res, next) => download(req, res, next, false);
exports.staffAttachment = (req, res, next) => download(req, res, next, true);
exports.decide = async (req, res) => {
  const reference = await staffRow(req); bodyKeys(req.body, ['keputusan', 'catatan']);
  if (!['TERIMA', 'TOLAK'].includes(req.body.keputusan)) throw invalid('Pilih keputusan Terima atau Tolak.');
  const status = req.body.keputusan === 'TERIMA' ? 'DITERIMA' : 'DITOLAK';
  const note = string(req.body.catatan, 'Catatan keputusan', 1000, status === 'DITERIMA');
  const row = await sequelize.transaction(async t => {
    await activeStudent(reference.id_siswa, t);
    const reviewer = await models.guru.findByPk(req.user.id, opts(t));
    const role = reviewer && await models.peran.findByPk(reviewer.id_peran_utama, { transaction: t });
    const granted = reviewer && (role?.kode === 'KESISWAAN' || await models.role_grant.findOne({where:{id_guru:reviewer.id,kode_peran:'KESISWAAN'},transaction:t}));
    if (!reviewer || reviewer.status_akun !== 'AKTIF' || !granted) throw fail(403, 'FORBIDDEN', 'Kewenangan pemeriksa sudah berakhir.');
    const row = await models.pengajuan_prestasi.findByPk(reference.id, opts(t));
    if (row.status === status) return row;
    if (row.status !== 'MENUNGGU') throw conflict('Pengajuan sudah diputuskan atau belum dikirim.');
    let portfolio = null;
    if (status === 'DITERIMA') {
      const values = data(row.toJSON());
      if (!row.lokasi_berkas) throw invalid('Bukti pengajuan belum tersedia.');
      await fs.access(path.join(root, row.lokasi_berkas)).catch(() => { throw invalid('Bukti pengajuan tidak tersedia.'); });
      portfolio = await models.portofolio.create({ ...values, jenis: 'PRESTASI', status_catatan: 'AKTIF', id_guru_pencatat: req.user.id }, { transaction: t });
      await models.peserta.create({ id_portofolio: portfolio.id, id_siswa: row.id_siswa }, { transaction: t });
      await models.lampiran.create({ id_portofolio: portfolio.id, nama_berkas: row.nama_berkas, lokasi_berkas: row.lokasi_berkas, jenis_berkas: row.jenis_berkas, waktu_unggah: row.waktu_unggah }, { transaction: t });
      await audit(req, 'portofolio', portfolio.id, null, { ...portfolio.toJSON(), peserta: String(row.id_siswa) }, 'SETUJUI_PRESTASI_SISWA', t);
    }
    await row.update({ status, id_portofolio: portfolio?.id ?? null, id_guru_pemeriksa: req.user.id, waktu_keputusan: new Date(), catatan_keputusan: note }, { transaction: t });
    await audit(req, 'pengajuan_prestasi', row.id, { status: 'MENUNGGU' }, { status }, 'PUTUSKAN_PENGAJUAN_PRESTASI', t); return row;
  });
  let badge_recalculation = 'not_needed';
  if (row.status === 'DITERIMA') {
    try { badge_recalculation = (await require('../services/badges').reconcile({ studentIds: [row.id_siswa] })).skipped ? 'pending' : 'complete'; }
    catch { badge_recalculation = 'pending'; }
  }
  res.set('Cache-Control', 'no-store').json({ data: dto(row), meta: { badge_recalculation } });
};
