const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');

const {
  getXPLeaderboard,
  getStudentXPBreakdown,
  getTestLeaderboard,
  getBatchXPStats,
  awardBonusXP
} = require('../controllers/leaderboardController');

// ==================== PUBLIC/STUDENT ROUTES ====================

// Get XP leaderboard (all students or filtered by batch)
router.get('/xp', authGuard, getXPLeaderboard);

// Get test leaderboard
router.get('/tests/:testId', authGuard, getTestLeaderboard);

// Get student's XP breakdown (students can view own, teachers can view any)
router.get('/students/:studentId/xp', authGuard, getStudentXPBreakdown);

// ==================== TEACHER/ADMIN ROUTES ====================

// Get batch XP statistics
router.get('/batches/:batch/xp-stats', authGuard, roleGuard('teacher', 'admin'), getBatchXPStats);

// Award bonus XP to student
router.post('/students/:studentId/bonus-xp', authGuard, roleGuard('teacher', 'admin'), awardBonusXP);

module.exports = router;
