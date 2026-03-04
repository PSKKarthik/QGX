const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  addQuestion,
  getQuestion,
  getTestQuestions,
  updateQuestion,
  deleteQuestion,
  reorderQuestions,
  duplicateQuestion,
  bulkAddQuestions
} = require('../controllers/questionController');

// ==================== TEACHER ROUTES ====================

// Add question to test (all 8 formats)
router.post('/tests/:testId/questions', authGuard, roleGuard('teacher'), addQuestion);

// Get all questions for a test
router.get('/tests/:testId/questions', authGuard, roleGuard('teacher'), getTestQuestions);

// Bulk add questions (for AI generation)
router.post('/tests/:testId/questions/bulk', authGuard, roleGuard('teacher'), bulkAddQuestions);

// Reorder questions
router.post('/tests/:testId/questions/reorder', authGuard, roleGuard('teacher'), reorderQuestions);

// Get single question
router.get('/:id', authGuard, roleGuard('teacher'), getQuestion);

// Update question
router.patch('/:id', authGuard, roleGuard('teacher'), updateQuestion);

// Delete question
router.delete('/:id', authGuard, roleGuard('teacher'), deleteQuestion);

// Duplicate question
router.post('/:id/duplicate', authGuard, roleGuard('teacher'), duplicateQuestion);

module.exports = router;
