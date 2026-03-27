const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const ann = require('../controllers/announcementController');

const annValidation = [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 200 }).withMessage('Title cannot exceed 200 characters'),
  body('content').trim().notEmpty().withMessage('Content is required').isLength({ max: 5000 }).withMessage('Content cannot exceed 5000 characters'),
  body('targetAudience').optional().isIn(['all', 'students', 'teachers']).withMessage('targetAudience must be all, students, or teachers'),
  body('priority').optional().isIn(['normal', 'important', 'urgent']).withMessage('priority must be normal, important, or urgent'),
];

// All routes require auth
router.use(authGuard);

// Anyone can view announcements (filtered by role in controller)
router.get('/', ann.getAll);

// Teachers + Admin can create
router.post('/', roleGuard('teacher', 'admin'), annValidation, validate, ann.create);

// Teachers get their own announcements
router.get('/mine', roleGuard('teacher', 'admin'), ann.getMine);

// Pending acknowledgements for current user (must be before /:id)
router.get('/pending-acknowledge', ann.getPendingAcknowledge);

// Teachers + Admin can update/delete (ownership checked in controller)
router.put('/:id', roleGuard('teacher', 'admin'), annValidation, validate, ann.update);
router.delete('/:id', roleGuard('teacher', 'admin'), ann.remove);

// Mark seen / acknowledge (any authenticated user)
router.patch('/:id/seen', ann.markSeen);
router.patch('/:id/acknowledge', ann.acknowledge);

module.exports = router;
