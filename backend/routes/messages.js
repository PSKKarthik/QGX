const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const { authGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const ctrl = require('../controllers/messageController');

// All routes require authentication
router.use(authGuard);

// GET /api/messages/inbox — list conversation threads
router.get('/inbox', ctrl.getInbox);

// GET /api/messages/unread-count
router.get('/unread-count', ctrl.getUnreadCount);

// GET /api/messages/users — search messageable users
router.get('/users', ctrl.getMessageableUsers);

// GET /api/messages/conversation/:userId — load messages with a specific user
router.get(
  '/conversation/:userId',
  [param('userId').isMongoId().withMessage('Invalid user ID')],
  validate,
  ctrl.getConversation
);

// POST /api/messages/:userId — send a message
router.post(
  '/:userId',
  [
    param('userId').isMongoId().withMessage('Invalid recipient ID'),
    body('content').trim().notEmpty().withMessage('Content is required').isLength({ max: 2000 }),
  ],
  validate,
  ctrl.sendMessage
);

// DELETE /api/messages/:messageId — soft-delete a message
router.delete(
  '/:messageId',
  [param('messageId').isMongoId().withMessage('Invalid message ID')],
  validate,
  ctrl.deleteMessage
);

module.exports = router;
