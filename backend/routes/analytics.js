const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  getAttendanceOverview,
  getBatchComparison,
  getStudentEngagement,
  getFeedbackAnalytics,
  getClassPerformance,
  getExportData
} = require('../controllers/analyticsController');

// ===================== ATTENDANCE ANALYTICS =====================
// GET /api/analytics/attendance/overview
// Query params: teacherId, startDate, endDate, batch, courseId
router.get('/attendance/overview', authGuard, roleGuard('teacher', 'admin'), getAttendanceOverview);

// GET /api/analytics/batch/comparison
// Query params: startDate, endDate, courseId
router.get('/batch/comparison', authGuard, roleGuard('teacher', 'admin'), getBatchComparison);

// ===================== STUDENT ANALYTICS =====================
// GET /api/analytics/student/:studentId/engagement
// Query params: startDate, endDate
router.get('/student/:studentId/engagement', authGuard, getStudentEngagement);

// ===================== FEEDBACK ANALYTICS =====================
// GET /api/analytics/feedback
// Query params: teacherId, startDate, endDate, batch, courseId
router.get('/feedback', authGuard, roleGuard('teacher', 'admin'), getFeedbackAnalytics);

// ===================== CLASS PERFORMANCE =====================
// GET /api/analytics/class/:entryId/performance
router.get('/class/:entryId/performance', authGuard, roleGuard('teacher', 'admin'), getClassPerformance);

// ===================== EXPORT DATA =====================
// GET /api/analytics/export
// Query params: type (attendance|student-detail), teacherId, startDate, endDate, batch, courseId
router.get('/export', authGuard, roleGuard('teacher', 'admin'), getExportData);

module.exports = router;
