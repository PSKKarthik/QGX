const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  generateQRCode,
  uploadWebcamPhoto,
  flagWebcamPhoto,
  getRedAlerts,
  getAntiCheatReport,
  getAntiCheatSummary
} = require('../controllers/antiCheatController');

// ==================== TEACHER ROUTES ====================

// Generate QR code for test
router.post('/tests/:testId/qrcode', authGuard, roleGuard('teacher'), generateQRCode);

// Get red alerts for test
router.get('/tests/:testId/red-alerts', authGuard, roleGuard('teacher'), getRedAlerts);

// Get anti-cheat report for attempt
router.get('/attempts/:attemptId/report', authGuard, roleGuard('teacher'), getAntiCheatReport);

// Get anti-cheat summary for test
router.get('/tests/:testId/summary', authGuard, roleGuard('teacher'), getAntiCheatSummary);

// Flag webcam photo
router.post('/attempts/:attemptId/photos/:photoIndex/flag', authGuard, roleGuard('teacher'), flagWebcamPhoto);

// ==================== STUDENT ROUTES ====================

// Upload webcam photo
router.post('/attempts/:attemptId/webcam', authGuard, roleGuard('student'), uploadWebcamPhoto);

module.exports = router;
