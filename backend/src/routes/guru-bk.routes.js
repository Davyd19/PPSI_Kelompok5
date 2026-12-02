const express = require('express');
const router = express.Router();
const { authenticate } = require('../controllers/auth.controller');
const c = require('../controllers/kasus.controller');
const fail = require('../utils/api-error');

router.use(authenticate, (req, res, next) => {
  if (req.user?.kind !== 'guru') {
    throw fail(403, 'FORBIDDEN', 'Hanya akun Guru yang dapat mengakses fitur ini.');
  }
  const hasRole = req.user.available_roles?.includes('GURU_BK') ||
                  req.user.roles?.includes('GURU_BK') ||
                  req.user.roles?.includes('ADMIN');
  if (!hasRole) {
    throw fail(403, 'FORBIDDEN', 'Fitur ini hanya dapat diakses oleh Guru BK.');
  }
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/kasus', c.daftarKasusGuruBk);
router.get('/kasus/:id', c.detailKasusGuruBk);
router.post('/kasus/:id/verifikasi', c.verifikasiLaporan);
router.get('/kasus/:id/rencana-konseling', c.getRencanaKonseling);
router.post('/kasus/:id/rencana-konseling', c.simpanRencanaKonseling);
router.post('/kasus/:id/catatan-konseling', c.catatanKonseling);
router.post('/kasus/:id/tindak-lanjut-ortu', c.tindakLanjutOrtu);
router.post('/kasus/:id/pemantauan', c.pemantauan);
router.post('/kasus/:id/tindak-lanjut', c.tindakLanjutTambahan);
router.post('/kasus/:id/eskalasi', c.eskalasi);
router.post('/kasus/:id/tutup', c.tutupKasus);

module.exports = router;
