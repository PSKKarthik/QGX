const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  createTest,
  getTeacherTests,
  getTestById,
  updateTest,
  deleteTest,
  activateTest,
  deactivateTest,
  getAvailableTests,
  checkTestCode,
  getTestStats
} = require('../controllers/testController');

// ===================== TEACHER ROUTES =====================
// Create test
router.post('/create', authGuard, roleGuard('teacher'), createTest);

// Get all teacher's tests
router.get('/teacher/my-tests', authGuard, roleGuard('teacher'), getTeacherTests);

// Update test
router.patch('/:id', authGuard, roleGuard('teacher'), updateTest);

// Delete test
router.delete('/:id', authGuard, roleGuard('teacher'), deleteTest);

// Activate test
router.patch('/:id/activate', authGuard, roleGuard('teacher'), activateTest);

// Deactivate test
router.patch('/:id/deactivate', authGuard, roleGuard('teacher'), deactivateTest);

// Get test statistics
router.get('/:id/stats', authGuard, roleGuard('teacher'), getTestStats);

// ===================== STUDENT ROUTES =====================
// Get available tests for student
router.get('/student/available', authGuard, roleGuard('student'), getAvailableTests);

// Check test code
router.post('/check-code', authGuard, checkTestCode);

// ===================== COMMON ROUTES =====================
// Get single test (auth checks inside controller)
router.get('/:id', authGuard, getTestById);

module.exports = router;
