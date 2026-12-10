const router = require('express').Router();
const auth = require('../controllers/auth.controller');
const fail = require('../utils/api-error');
const k = require('../controllers/kesiswaan.controller');
const p = require('../controllers/prestasi.controller');
const submissions = require('../controllers/achievement-submissions.controller');
const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');

// A separate mobile surface keeps the web-only administrative endpoints closed.
router.use(auth.authenticate, (req, res, next) => {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'guru' ||
      !req.user.available_roles?.includes('KESISWAAN')) {
    throw fail(403, 'FORBIDDEN', 'Fitur ini hanya tersedia untuk Kesiswaan melalui aplikasi mobile.');
  }
  res.set('Cache-Control', 'no-store');
  req.kesiswaanMobileScope = true;
  next();
});
router.get('/dashboard', k.dashboard);
router.get('/lookups', k.lookups);
router.get('/reports', k.reports);
router.post('/reports', k.createReport);
router.post('/reports/:id/verify', k.verify);
router.get('/proposals', k.proposals);
router.post('/proposals/:id/decision', k.decide);
router.get('/achievements', p.list);
router.get('/achievement-submissions', submissions.staffList);
router.get('/achievement-submissions/:id', submissions.staffDetail);
router.get('/achievement-submissions/:id/attachment', submissions.staffAttachment);
router.post('/achievement-submissions/:id/decision', submissions.decide);
router.get('/clubs', async (req, res) => {
  const rows = await sequelize.query(`SELECT pe.id, e.nama, ta.nama AS tahun_ajaran,
      pb.tanggal_mulai, pb.tanggal_selesai,
      (SELECT COUNT(*) FROM keanggotaan_ekstrakurikuler a
       WHERE a.id_periode_ekstrakurikuler=pe.id) AS jumlah_anggota
    FROM penugasan_pembina pb
    JOIN periode_ekstrakurikuler pe ON pe.id=pb.id_periode_ekstrakurikuler
    JOIN ekstrakurikuler e ON e.id=pe.id_ekstrakurikuler
    JOIN tahun_ajaran ta ON ta.id=pe.id_tahun_ajaran
    WHERE pb.id_guru=:teacher
    ORDER BY ta.id DESC,e.nama ASC`, { type: QueryTypes.SELECT, replacements: { teacher: req.user.id } });
  res.json({ data: rows });
});
module.exports = router;
