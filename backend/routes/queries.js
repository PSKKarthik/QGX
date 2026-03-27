const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const qc = require('../controllers/queryController');

const queryValidation = [
  body('title').trim().notEmpty().withMessage('Title is required').isLength({ max: 300 }).withMessage('Title cannot exceed 300 characters'),
  body('content').trim().notEmpty().withMessage('Content is required').isLength({ max: 10000 }).withMessage('Content cannot exceed 10000 characters'),
];

// All routes require auth
router.use(authGuard);

// ==================== QUERY ROUTES ====================
router.post('/', queryValidation, validate, qc.postQuery);
router.get('/public', qc.getPublicForums);
router.get('/admin/posts', roleGuard('admin'), qc.getAdminForumPosts);
router.get('/bookmarks', qc.getUserBookmarks);
router.get('/', qc.getQueries);
router.get('/:id', qc.getQueryById);
router.patch('/:id/like', qc.toggleLikeQuery);
router.patch('/:id/dislike', qc.toggleDislikeQuery);
router.patch('/:id/heart', qc.toggleHeartQuery);
router.patch('/:id/bookmark', qc.toggleBookmark);
router.patch('/:id/edit', qc.editQuery);
router.patch('/:id/pin', roleGuard('teacher', 'admin'), qc.pinQuery);
router.patch('/:id/make-public', roleGuard('teacher', 'admin'), qc.makePublic);
router.patch('/:id/feature', roleGuard('admin'), qc.featureQuery);
router.patch('/:id/report', qc.reportQuery);
router.patch('/:id/clear-reports', roleGuard('teacher', 'admin'), qc.clearReports);
router.delete('/:id', qc.deleteQuery);

// ==================== ANSWER ROUTES (nested under query) ====================
router.post('/:id/answer', qc.postAnswer);

// ==================== ANSWER ROUTES (standalone) ====================
router.patch('/answers/:id/like', qc.toggleLikeAnswer);
router.patch('/answers/:id/dislike', qc.toggleDislikeAnswer);
router.patch('/answers/:id/heart', qc.toggleHeartAnswer);
router.patch('/answers/:id/best', qc.markBestAnswer);
router.patch('/answers/:id/edit', qc.editAnswer);
router.delete('/answers/:id', qc.deleteAnswer);

// ==================== SUB-COMMENT ROUTES ====================
router.post('/answers/:id/subcomment', qc.postSubComment);
router.patch('/subcomments/:id/like', qc.toggleLikeSubComment);
router.patch('/subcomments/:id/dislike', qc.toggleDislikeSubComment);
router.delete('/subcomments/:id', qc.deleteSubComment);

module.exports = router;
