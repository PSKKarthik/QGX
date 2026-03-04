const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  submitFeedback,
  getClassFeedback,
  getMyFeedback,
  respondToFeedback
} = require('../controllers/feedbackController');

// ===================== SUBMIT/UPDATE FEEDBACK =====================
// POST /api/feedback/submit
router.post('/submit', authGuard, roleGuard('student'), submitFeedback);

// ===================== GET FEEDBACK =====================
// GET /api/feedback/class/:entryId (teacher/admin only)
router.get('/class/:entryId', authGuard, roleGuard('teacher', 'admin'), getClassFeedback);

// GET /api/feedback/my/:entryId (student's own feedback)
router.get('/my/:entryId', authGuard, getMyFeedback);

// ===================== TEACHER RESPONSE =====================
// POST /api/feedback/:feedbackId/respond
router.post('/:feedbackId/respond', authGuard, roleGuard('teacher', 'admin'), respondToFeedback);

module.exports = router;
