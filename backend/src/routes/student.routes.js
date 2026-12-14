const express = require('express');
const router = express.Router();
const { authenticate } = require('../controllers/auth.controller');
const student = require('../controllers/student');

router.use(authenticate);

router.get('/dashboard', student.dashboard);

router.get('/attendance/zuhur', student.zuhurToday);
router.post('/attendance/zuhur/:id/berhalangan', student.declareExcused);
router.post('/attendance/scan', student.scanAttendance);
router.get('/attendance/history', student.attendanceHistory);

router.get('/counseling', student.counseling);

router.get('/badges', student.badges);

router.get('/extracurriculars', student.extracurriculars);
router.get('/extracurriculars/:id', student.extracurricularDetail);
router.post('/extracurriculars/:id/register', student.registerExtracurricular);

router.get('/achievements', student.achievements);
router.post('/achievements/submit', student.submitAchievement);
const submissions = require('../controllers/achievement-submissions.controller');
router.get('/achievement-submissions', submissions.studentList);
router.post('/achievement-submissions', submissions.create);
router.get('/achievement-submissions/:id', submissions.studentDetail);
router.patch('/achievement-submissions/:id', submissions.update);
router.post('/achievement-submissions/:id/attachment', express.raw({ type: ['image/jpeg', 'image/png', 'application/octet-stream'], limit: '5mb' }), submissions.upload);
router.get('/achievement-submissions/:id/attachment', submissions.studentAttachment);
router.post('/achievement-submissions/:id/submit', submissions.submit);

router.get('/notifications', student.notifications);
router.get('/notifications/:id', student.notificationDetail);
router.post('/notifications/read-all', student.markNotificationsRead);
router.post('/notifications/read', student.markNotificationsRead);

module.exports = router;
