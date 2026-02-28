const express = require('express');
const router = express.Router();
const multer = require('multer');
const { authGuard, roleGuard } = require('../middleware/auth');
const { uploadMaterial } = require('../middleware/upload');
const courses = require('../controllers/courseController');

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
router.post('/', roleGuard('teacher', 'admin'), courses.create);

// Update course
router.put('/:id', roleGuard('teacher', 'admin'), courses.update);

// Delete (archive) course
router.delete('/:id', roleGuard('teacher', 'admin'), courses.deleteCourse);

// Materials
router.post('/:courseId/materials', roleGuard('teacher', 'admin'), uploadMaterial.single('file'), courses.addMaterial);
router.delete('/:courseId/materials/:materialId', roleGuard('teacher', 'admin'), courses.removeMaterial);

// Enrollment
router.post('/:courseId/enroll', roleGuard('student'), courses.enroll);
router.delete('/:courseId/unenroll', roleGuard('student'), courses.unenroll);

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
