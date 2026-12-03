const router = require('express').Router();
const demo = require('../controllers/demo.controller');
const {
  validateRole
} = require('../validators/demo.validation');
const {
  nodeEnv
} = require('../config/env');
const auth = require('../controllers/auth.controller');
router.post('/auth/login', auth.login);
const session = require('../controllers/auth-session.controller');
router.post('/auth/refresh', session.refresh);
router.post('/auth/logout', session.logout);
router.get('/auth/me', auth.authenticate, auth.me);
const profile=require('../controllers/profile.controller');
router.get('/auth/profile',auth.authenticate,profile.show);
router.patch('/auth/profile',auth.authenticate,profile.update);
router.post('/auth/password',auth.authenticate,profile.password);
router.get('/auth/avatar',auth.authenticate,profile.avatar);
router.post('/auth/avatar',auth.authenticate,require('express').raw({type:['image/jpeg','image/png','application/octet-stream'],limit:'2mb'}),profile.upload);
router.post('/auth/avatar/remove',auth.authenticate,profile.remove);
router.post('/auth/keep-alive', auth.authenticate, session.keepAlive);
router.use(['/student','/parent','/guru','/guru-bk','/wali-kelas','/kesiswaan','/kepala-sekolah'],auth.authenticate,async(req,res,next)=>{try{await require('../utils/zuhur-attendance').reconcile();next();}catch(e){next(e);}});
router.use('/student/ekskul-tugas', require('./student-ekskul-tasks.routes'));
router.use('/student', require('./student.routes'));
router.use('/parent', require('./parent.routes'));
router.get('/student/badges', auth.authenticate, async (req,res) => {
  if (req.authPlatform !== 'mobile' || req.user.kind !== 'siswa') {
    throw require('../utils/api-error')(403,'FORBIDDEN','Koleksi hanya tersedia untuk siswa.');
  }
  res.set('Cache-Control','no-store').json({data:await require('../services/badges').collection(req.user.id)});
});
router.post('/student/presensi/scan', auth.authenticate, require('../controllers/presensi-sekolah.controller').scan);
router.use('/guru-bk', require('./pendampingan.routes')('GURU_BK'));
router.use('/wali-kelas', require('./pendampingan.routes')('WALI_KELAS'));
router.use('/guru', require('./guru.routes'));
router.use('/kesiswaan', require('./kesiswaan.routes'));
router.use('/pembina', require('./pembina.routes'));
router.use('/kepala-sekolah', require('./kepsek.routes'));
router.use('/admin', require('./admin.routes'));
router.get('/health', (req, res) => res.json({
  data: {
    status: 'ok',
    database: 'not_checked',
    simulation: true
  }
}));
// Demo dinonaktifkan pada lingkungan production; ini bukan mekanisme autentikasi.
if (nodeEnv !== 'production') {
  router.get('/demo/profiles', demo.profiles);
  router.get('/demo/dashboard', validateRole, demo.dashboard);
}
module.exports = router;
