const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');

const testCreateValidation = [
  body('testName').trim().notEmpty().withMessage('Test name is required').isLength({ max: 300 }).withMessage('Test name cannot exceed 300 characters'),
  body('duration').isInt({ min: 1 }).withMessage('duration must be a positive integer (minutes)'),
  body('totalMarks').isInt({ min: 1 }).withMessage('totalMarks must be a positive integer'),
];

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
  getTestStats,
  getActiveStudents,
  getAllTestsAdmin
} = require('../controllers/testController');

// ===================== TEACHER ROUTES =====================
// Create test
router.post('/create', authGuard, roleGuard('teacher'), testCreateValidation, validate, createTest);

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

// Get active students taking the test
router.get('/:id/active-students', authGuard, roleGuard('teacher'), getActiveStudents);

// ===================== ADMIN ROUTES =====================
// Get all tests platform-wide
router.get('/admin/all', authGuard, roleGuard('admin'), getAllTestsAdmin);

// ===================== STUDENT ROUTES =====================
// Get available tests for student
router.get('/student/available', authGuard, roleGuard('student'), getAvailableTests);

// Check test code
router.post('/check-code', authGuard, checkTestCode);

// ===================== COMMON ROUTES =====================
// Get single test (auth checks inside controller)
router.get('/:id', authGuard, getTestById);

module.exports = router;
