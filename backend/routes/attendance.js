const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  markOnlineAttendance,
  verifyCode,
  getEntryAttendance,
  getStudentAttendance,
  getStudentStats,
  getTeacherReport,
  getCourseReport,
  getPlatformStats,
  notifyAbsentees,
  exportAttendancePDF
} = require('../controllers/attendanceController');

// ===================== MARK ATTENDANCE =====================
// POST /api/attendance/mark-online
router.post('/mark-online', authGuard, roleGuard('student'), markOnlineAttendance);

// POST /api/attendance/verify-code
router.post('/verify-code', authGuard, roleGuard('student'), verifyCode);

// ===================== GET ATTENDANCE RECORDS =====================
// GET /api/attendance/entry/:entryId
router.get('/entry/:entryId', authGuard, getEntryAttendance);

// GET /api/attendance/student/:id
router.get('/student/:id', authGuard, getStudentAttendance);

// GET /api/attendance/student/:id/stats
router.get('/student/:id/stats', authGuard, getStudentStats);

// ===================== REPORTS =====================
// GET /api/attendance/report/:teacherId
router.get('/report/:teacherId', authGuard, roleGuard('teacher', 'admin'), getTeacherReport);

// GET /api/attendance/course/:id/report
router.get('/course/:id/report', authGuard, roleGuard('teacher', 'admin'), getCourseReport);

// GET /api/attendance/admin/platform-stats
router.get('/admin/platform-stats', authGuard, roleGuard('admin'), getPlatformStats);

// GET /api/attendance/export-pdf  (student: download own attendance report as PDF)
router.get('/export-pdf', authGuard, roleGuard('student'), exportAttendancePDF);

// ===================== NOTIFY ABSENTEES =====================
// POST /api/attendance/notify-absentees
router.post('/notify-absentees', authGuard, roleGuard('teacher', 'admin'), notifyAbsentees);

module.exports = router;
