const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  initializeBadges,
  getUserBadges,
  checkUserBadges
} = require('../controllers/badgeController');

// POST /api/badges/initialize - Initialize default badges (admin only)
router.post('/initialize', authGuard, roleGuard('admin'), initializeBadges);

// GET /api/badges/my - Get current user's badges
router.get('/my', authGuard, getUserBadges);

// GET /api/badges/user/:userId - Get badges for specific user
router.get('/user/:userId', authGuard, getUserBadges);

// POST /api/badges/check - Check for new badges
router.post('/check', authGuard, checkUserBadges);

module.exports = router;
