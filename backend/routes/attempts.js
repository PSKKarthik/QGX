const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  startAttempt,
  getCurrentAttempt,
  submitAnswer,
  submitGhostAnswer,
  logTabSwitch,
  logFullscreenExit,
  submitTest,
  reviewTest,
  getMyAttempts
} = require('../controllers/attemptController');

// ==================== STUDENT ROUTES ====================

// Start test attempt
router.post('/tests/:testId/start', authGuard, roleGuard('student'), startAttempt);

// Get current attempt (resume test)
router.get('/:attemptId', authGuard, roleGuard('student'), getCurrentAttempt);

// Submit answer for a question
router.post('/:attemptId/answer', authGuard, roleGuard('student'), submitAnswer);

// Submit ghost answer (for cheat detection)
router.post('/:attemptId/ghost-answer', authGuard, roleGuard('student'), submitGhostAnswer);

// Log anti-cheat events
router.post('/:attemptId/log-tab-switch', authGuard, roleGuard('student'), logTabSwitch);
router.post('/:attemptId/log-fullscreen-exit', authGuard, roleGuard('student'), logFullscreenExit);

// Submit test (finalize)
router.post('/:attemptId/submit', authGuard, roleGuard('student'), submitTest);

// Review test results
router.get('/:attemptId/review', authGuard, roleGuard('student'), reviewTest);

// Get all my attempts for a test
router.get('/tests/:testId/my-attempts', authGuard, roleGuard('student'), getMyAttempts);

module.exports = router;
