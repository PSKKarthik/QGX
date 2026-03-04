const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  getTestAttempts,
  getAttemptForGrading,
  gradeQuestion,
  finalizeGrading,
  batchGrade,
  addTimeExtension,
  resetAttempt,
  exportResults
} = require('../controllers/gradingController');

// ==================== TEACHER ROUTES ====================

// Get all attempts for a test (with filters)
router.get('/tests/:testId/attempts', authGuard, roleGuard('teacher'), getTestAttempts);

// Get single attempt for grading
router.get('/attempts/:attemptId/grade', authGuard, roleGuard('teacher'), getAttemptForGrading);

// Grade single question
router.post('/attempts/:attemptId/grade/:questionId', authGuard, roleGuard('teacher'), gradeQuestion);

// Batch grade multiple questions
router.post('/attempts/:attemptId/batch-grade', authGuard, roleGuard('teacher'), batchGrade);

// Finalize grading (calculate score and award XP)
router.post('/attempts/:attemptId/finalize', authGuard, roleGuard('teacher'), finalizeGrading);

// Add time extension
router.post('/attempts/:attemptId/extend-time', authGuard, roleGuard('teacher'), addTimeExtension);

// Reset attempt
router.post('/attempts/:attemptId/reset', authGuard, roleGuard('teacher'), resetAttempt);

// Export results to CSV
router.get('/tests/:testId/export', authGuard, roleGuard('teacher'), exportResults);

module.exports = router;
