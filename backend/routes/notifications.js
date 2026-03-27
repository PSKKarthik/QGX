const express = require('express');
const router = express.Router();
const {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
  markActionTaken
} = require('../controllers/notificationController');
const { authGuard } = require('../middleware/auth');

// All routes require authentication
router.use(authGuard);

// Get my notifications
router.get('/my', getMyNotifications);

// Get unread count
router.get('/unread-count', getUnreadCount);

// Mark notification as read
router.patch('/:id/read', markAsRead);

// Mark all as read
router.patch('/read-all', markAllAsRead);

// Mark action taken
router.patch('/:id/action', markActionTaken);

// Clear all notifications — must be before /:id or Express will match 'clear-all' as an id
router.delete('/clear-all', clearAllNotifications);

// Delete notification
router.delete('/:id', deleteNotification);

module.exports = router;
