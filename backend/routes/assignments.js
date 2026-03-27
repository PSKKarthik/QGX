const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { submissionUpload } = require('../middleware/upload');
const assignmentController = require('../controllers/assignmentController');
const submissionController = require('../controllers/submissionController');
const { getGlobalLeaderboard, getCourseLeaderboard } = require('../controllers/xpController');

// All routes require authentication
router.use(authGuard);

// ==================== LEADERBOARD ROUTES (MUST BE FIRST) ====================

// Global leaderboard
router.get('/leaderboard/global', async (req, res) => {
  try {
    const { page = 1 } = req.query;
    const result = await getGlobalLeaderboard(parseInt(page));
    res.json(result);
  } catch (error) {
    console.error('Leaderboard Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

// Per-course leaderboard
router.get('/leaderboard/course/:courseId', async (req, res) => {
  try {
    const { page = 1 } = req.query;
    const result = await getCourseLeaderboard(req.params.courseId, parseInt(page));
    res.json(result);
  } catch (error) {
    console.error('Course Leaderboard Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

// ==================== SUBMISSION ROUTES (BEFORE GENERIC :ID) ====================

// Teacher: Grade submission
router.post('/submissions/:id/grade', roleGuard('teacher', 'admin'), submissionController.gradeSubmission);

// Teacher: Request resubmission
router.post('/submissions/:id/resubmit', roleGuard('teacher', 'admin'), submissionController.requestResubmission);

// Student/Teacher: Get submission detail & feedback
router.get('/submissions/:id', submissionController.getStudentSubmission);

// ==================== NAMED ASSIGNMENT ROUTES (BEFORE GENERIC :ID) ====================

const assignmentCreateValidation = [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 300 }).withMessage('Title cannot exceed 300 characters'),
  body('deadline').optional().isISO8601().withMessage('deadline must be a valid ISO 8601 date'),
  body('maxMarks').optional().isInt({ min: 1 }).withMessage('maxMarks must be a positive integer'),
];

// Teacher: Create assignment
router.post('/', roleGuard('teacher', 'admin'), assignmentCreateValidation, validate, assignmentController.create);

// Teacher: Get own assignments
router.get('/teacher/:id', roleGuard('teacher', 'admin'), assignmentController.getTeacherAssignments);

// Student: Get assigned assignments
router.get('/student/:id', roleGuard('student'), assignmentController.getStudentAssignments);

// Admin: Get all assignments
router.get('/admin/all', roleGuard('admin'), assignmentController.getAllAssignments);

// ==================== ASSIGNMENT ROUTES WITH ACTIONS ====================

// Student: Submit assignment (multer parses multipart FormData including optional file)
router.post('/:id/submit', roleGuard('student'), submissionUpload.single('file'), submissionController.submit);

// Teacher: Get all submissions for assignment
router.get('/:id/submissions', roleGuard('teacher', 'admin'), submissionController.getSubmissions);

// Teacher: Publish assignment
router.post('/:id/publish', roleGuard('teacher', 'admin'), assignmentController.publish);

// Student: Get own submissions for assignment
router.get('/:assignmentId/my-submissions', roleGuard('student'), submissionController.getStudentSubmissions);

// ==================== GENERIC ASSIGNMENT ROUTES (LAST) ====================

// Get assignment detail (access checked in controller)
router.get('/:id', assignmentController.getById);

// Teacher: Update draft assignment
router.patch('/:id', roleGuard('teacher', 'admin'), assignmentController.update);

// Teacher/Admin: Delete assignment
router.delete('/:id', roleGuard('teacher', 'admin'), assignmentController.delete);

module.exports = router;
