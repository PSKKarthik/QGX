const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { uploadMaterial, thumbnailUpload } = require('../middleware/upload');
const courses = require('../controllers/courseController');
const comments = require('../controllers/commentController');

const courseBodyValidation = [
  body('title').trim().notEmpty().withMessage('Course title is required').isLength({ max: 300 }).withMessage('Title cannot exceed 300 characters'),
  body('code').trim().notEmpty().withMessage('Course code is required').isLength({ max: 50 }).withMessage('Course code cannot exceed 50 characters'),
];

// All routes require auth
router.use(authGuard);

// Browse/search courses (filtered by role in controller)
router.get('/', courses.getAll);

// Teacher: my courses
router.get('/mine', roleGuard('teacher'), courses.getMyCourses);

// Student: my enrolled courses
router.get('/enrolled', roleGuard('student'), courses.getEnrolled);

// Get single course (access checked in controller)
router.get('/:id', courses.getById);

// Get enrolled students for a course
router.get('/:courseId/students', roleGuard('teacher', 'admin'), courses.getEnrolledStudents);

// Create course
router.post('/', roleGuard('teacher', 'admin'), courseBodyValidation, validate, courses.create);

// Update course
router.put('/:id', roleGuard('teacher', 'admin'), courseBodyValidation, validate, courses.update);

// Delete (archive) course
router.delete('/:id', roleGuard('teacher', 'admin'), courses.deleteCourse);

// Materials
router.post('/:courseId/materials', roleGuard('teacher', 'admin'), uploadMaterial.single('file'), courses.addMaterial);
router.delete('/:courseId/materials/:materialId', roleGuard('teacher', 'admin'), courses.removeMaterial);

// Enrollment
router.post('/:courseId/enroll', roleGuard('student'), courses.enroll);
router.delete('/:courseId/unenroll', roleGuard('student'), courses.unenroll);

// Progress tracking (students)
router.post('/:courseId/materials/:materialId/viewed', roleGuard('student'), courses.markMaterialViewed);
router.get('/:courseId/progress', roleGuard('student'), courses.getMyProgress);
router.get('/:courseId/certificate', roleGuard('student'), courses.downloadCertificate);

// Course rating (students, completed only)
router.post('/:courseId/rate', roleGuard('student'), courses.rateCourse);
router.get('/:courseId/ratings', courses.getCourseRatings);
router.get('/:courseId/my-rating', roleGuard('student'), courses.getMyRating);

// Material comments (enrolled students & course teacher)
router.get('/:courseId/materials/:materialId/comments', comments.getComments);
router.post('/:courseId/materials/:materialId/comments', comments.postComment);
router.delete('/comments/:commentId', comments.deleteComment);

// Course thumbnail upload (teacher only)
router.post('/:courseId/thumbnail', roleGuard('teacher'), thumbnailUpload.single('thumbnail'), courses.uploadThumbnail);

// Multer error handler
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File too large. Maximum size is 10 MB.' });
    }
    return res.status(400).json({ message: err.message });
  }
  if (err.message && err.message.includes('not allowed')) {
    return res.status(400).json({ message: err.message });
  }
  next(err);
});

module.exports = router;
