const express = require('express');
const router = express.Router();
const { authenticate } = require('../controllers/auth.controller');
const c = require('../controllers/kasus.controller');
const fail = require('../utils/api-error');

router.use(authenticate, (req, res, next) => {
  if (req.user?.kind !== 'guru') {
    throw fail(403, 'FORBIDDEN', 'Hanya akun Guru yang dapat mengakses fitur ini.');
  }
  const hasRole = req.user.available_roles?.includes('WALI_KELAS') ||
                  req.user.roles?.includes('WALI_KELAS') ||
                  req.user.roles?.includes('ADMIN');
  if (!hasRole) {
    throw fail(403, 'FORBIDDEN', 'Fitur ini hanya dapat diakses oleh Wali Kelas.');
  }
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/kasus', c.daftarKasusWaliKelas);
router.get('/kasus/:id', c.detailKasusWaliKelas);
router.post('/kasus/:id/catatan-pembinaan', c.catatanPembinaanWaliKelas);
router.post('/kasus/:id/tindak-lanjut-ortu', c.tindakLanjutOrtuWaliKelas);
router.post('/kasus/:id/pemantauan', c.pemantauanWaliKelas);
router.post('/kasus/:id/tindak-lanjut', c.tindakLanjutTambahanWaliKelas);
router.post('/kasus/:id/usulan', c.usulanWaliKelas);

module.exports = router;
