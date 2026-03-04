const { Badge, UserBadge } = require('../models/Badge');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const Query = require('../models/Query');

// ===================== INITIALIZE DEFAULT BADGES =====================
const DEFAULT_BADGES = [
  // Attendance Badges
  { badgeId: 'first-class', name: 'First Step', description: 'Attend your first class', emoji: '👣', category: 'attendance', criteria: { type: 'attendanceCount', value: 1 }, bonusXP: 10, rarity: 'common' },
  { badgeId: 'attendance-10', name: 'Regular Attendee', description: 'Attend 10 classes', emoji: '🎯', category: 'attendance', criteria: { type: 'attendanceCount', value: 10 }, bonusXP: 50, rarity: 'common' },
  { badgeId: 'attendance-50', name: 'Dedicated Student', description: 'Attend 50 classes', emoji: '🏆', category: 'attendance', criteria: { type: 'attendanceCount', value: 50 }, bonusXP: 200, rarity: 'rare' },
  { badgeId: 'attendance-100', name: 'Attendance Master', description: 'Attend 100 classes', emoji: '👑', category: 'attendance', criteria: { type: 'attendanceCount', value: 100 }, bonusXP: 500, rarity: 'epic' },
  { badgeId: 'perfect-week', name: 'Perfect Week', description: 'Attend all classes in a week', emoji: '⭐', category: 'attendance', criteria: { type: 'perfectWeek' }, bonusXP: 100, rarity: 'rare' },
  { badgeId: 'early-bird', name: 'Early Bird', description: 'Join 20 classes early (before start time)', emoji: '🌅', category: 'attendance', criteria: { type: 'earlyJoinCount', value: 20 }, bonusXP: 150, rarity: 'rare' },
  { badgeId: 'first-five', name: 'Quick Joiner', description: 'Be first to join a class 10 times', emoji: '🥇', category: 'attendance', criteria: { type: 'firstFiveCount', value: 10 }, bonusXP: 100, rarity: 'rare' },

  // XP Badges
  { badgeId: 'xp-100', name: 'Getting Started', description: 'Reach 100 XP', emoji: '🌱', category: 'xp', criteria: { type: 'xpTotal', value: 100 }, bonusXP: 20, rarity: 'common' },
  { badgeId: 'xp-500', name: 'Rising Star', description: 'Reach 500 XP', emoji: '⭐', category: 'xp', criteria: { type: 'xpTotal', value: 500 }, bonusXP: 50, rarity: 'common' },
  { badgeId: 'xp-1000', name: 'Power Player', description: 'Reach 1,000 XP', emoji: '💪', category: 'xp', criteria: { type: 'xpTotal', value: 1000 }, bonusXP: 100, rarity: 'rare' },
  { badgeId: 'xp-5000', name: 'XP Warrior', description: 'Reach 5,000 XP', emoji: '⚔️', category: 'xp', criteria: { type: 'xpTotal', value: 5000 }, bonusXP: 500, rarity: 'epic' },
  { badgeId: 'xp-10000', name: 'XP Legend', description: 'Reach 10,000 XP', emoji: '🏅', category: 'xp', criteria: { type: 'xpTotal', value: 10000 }, bonusXP: 1000, rarity: 'legendary' },

  // Engagement Badges
  { badgeId: 'first-query', name: 'Curious Mind', description: 'Post your first query', emoji: '💭', category: 'engagement', criteria: { type: 'queryCount', value: 1 }, bonusXP: 10, rarity: 'common' },
  { badgeId: 'query-10', name: 'Question Master', description: 'Post 10 queries', emoji: '❓', category: 'engagement', criteria: { type: 'queryCount', value: 10 }, bonusXP: 50, rarity: 'rare' },
  { badgeId: 'helpful-10', name: 'Helpful Peer', description: 'Answer 10 peer queries', emoji: '🤝', category: 'engagement', criteria: { type: 'answerCount', value: 10 }, bonusXP: 100, rarity: 'rare' },
  { badgeId: 'feedback-5', name: 'Feedback Provider', description: 'Provide feedback for 5 classes', emoji: '📝', category: 'engagement', criteria: { type: 'feedbackCount', value: 5 }, bonusXP: 50, rarity: 'common' },

  // Special Badges
  { badgeId: 'welcome', name: 'Welcome!', description: 'Join the QGX platform', emoji: '🎉', category: 'special', criteria: { type: 'signup' }, bonusXP: 5, rarity: 'common' },
  { badgeId: 'night-owl', name: 'Night Owl', description: 'Attend 5 classes after 8 PM', emoji: '🦉', category: 'special', criteria: { type: 'nightClassCount', value: 5 }, bonusXP: 50, rarity: 'rare' },
  { badgeId: 'weekend-warrior', name: 'Weekend Warrior', description: 'Attend 10 classes on weekends', emoji: '🏖️', category: 'special', criteria: { type: 'weekendClassCount', value: 10 }, bonusXP: 100, rarity: 'rare' },
];

exports.initializeBadges = async (req, res) => {
  try {
    for (const badgeData of DEFAULT_BADGES) {
      await Badge.findOneAndUpdate(
        { badgeId: badgeData.badgeId },
        badgeData,
        { upsert: true, new: true }
      );
    }
    res.json({ message: 'Badges initialized successfully', count: DEFAULT_BADGES.length });
  } catch (error) {
    console.error('Initialize badges error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET USER BADGES =====================
exports.getUserBadges = async (req, res) => {
  try {
    const userId = req.params.userId || req.user.id;

    const userBadges = await UserBadge.find({ userId }).sort({ earnedAt: -1 });
    const allBadges = await Badge.find({ isActive: true }).sort({ category: 1, rarity: 1 });

    // Enrich with badge details
    const enrichedBadges = userBadges.map(ub => {
      const badge = allBadges.find(b => b.badgeId === ub.badgeId);
      return {
        ...ub.toObject(),
        badge: badge ? badge.toObject() : null
      };
    });

    res.json({
      badges: enrichedBadges,
      allBadges: allBadges,
      totalEarned: userBadges.length,
      totalAvailable: allBadges.length
    });
  } catch (error) {
    console.error('Get user badges error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CHECK AND AWARD BADGES =====================
exports.checkBadges = async (userId) => {
  try {
    const user = await User.findById(userId);
    if (!user || user.role !== 'student') return [];

    const allBadges = await Badge.find({ isActive: true });
    const userBadges = await UserBadge.find({ userId });
    const earnedBadgeIds = new Set(userBadges.map(ub => ub.badgeId));

    const newBadges = [];

    for (const badge of allBadges) {
      if (earnedBadgeIds.has(badge.badgeId)) continue;

      const criteria = badge.criteria;
      let shouldAward = false;

      switch (criteria.type) {
        case 'signup':
          shouldAward = true;
          break;

        case 'attendanceCount':
          const attendanceCount = await Attendance.countDocuments({ studentId: userId });
          shouldAward = attendanceCount >= criteria.value;
          break;

        case 'xpTotal':
          shouldAward = user.xp >= criteria.value;
          break;

        case 'queryCount':
          const queryCount = await Query.countDocuments({ askedBy: userId });
          shouldAward = queryCount >= criteria.value;
          break;

        case 'answerCount':
          const Answer = require('../models/Answer');
          const answerCount = await Answer.countDocuments({ answeredBy: userId });
          shouldAward = answerCount >= criteria.value;
          break;

        case 'feedbackCount':
          const Feedback = require('../models/Feedback');
          const feedbackCount = await Feedback.countDocuments({ studentId: userId });
          shouldAward = feedbackCount >= criteria.value;
          break;

        case 'earlyJoinCount':
          const earlyJoins = await Attendance.countDocuments({
            studentId: userId,
            lateJoinMinutes: { $lte: 0 }
          });
          shouldAward = earlyJoins >= criteria.value;
          break;

        case 'firstFiveCount':
          const firstFiveCount = await Attendance.countDocuments({
            studentId: userId,
            isFirstToJoin: true
          });
          shouldAward = firstFiveCount >= criteria.value;
          break;

        case 'nightClassCount':
          const TimetableEntry = require('../models/TimetableEntry');
          const attendances = await Attendance.find({ studentId: userId }).select('entryId');
          const entryIds = attendances.map(a => a.entryId);
          const nightClasses = await TimetableEntry.countDocuments({
            entryId: { $in: entryIds },
            startTime: { $gte: '20:00' }
          });
          shouldAward = nightClasses >= criteria.value;
          break;

        case 'weekendClassCount':
          const attendances2 = await Attendance.find({ studentId: userId }).select('entryId');
          const entryIds2 = attendances2.map(a => a.entryId);
          const TimetableEntry2 = require('../models/TimetableEntry');
          const entries = await TimetableEntry2.find({ entryId: { $in: entryIds2 } });
          let weekendCount = 0;
          entries.forEach(entry => {
            const dayOfWeek = new Date(entry.date).getDay();
            if (dayOfWeek === 0 || dayOfWeek === 6) weekendCount++; // Sunday=0, Saturday=6
          });
          shouldAward = weekendCount >= criteria.value;
          break;
      }

      if (shouldAward) {
        const userBadge = await UserBadge.create({
          userId,
          badgeId: badge.badgeId,
          earnedAt: new Date()
        });

        // Award bonus XP if specified
        if (badge.bonusXP > 0) {
          await User.findByIdAndUpdate(userId, {
            $inc: { xp: badge.bonusXP }
          });
        }

        newBadges.push({
          ...badge.toObject(),
          earnedAt: userBadge.earnedAt,
          bonusXPAwarded: badge.bonusXP
        });
      }
    }

    return newBadges;
  } catch (error) {
    console.error('Check badges error:', error);
    return [];
  }
};

// ===================== MANUAL CHECK BADGES (API ENDPOINT) =====================
exports.checkUserBadges = async (req, res) => {
  try {
    const userId = req.user.id;
    const newBadges = await exports.checkBadges(userId);

    res.json({
      message: newBadges.length > 0 ? 'New badges earned!' : 'No new badges',
      newBadges,
      count: newBadges.length
    });
  } catch (error) {
    console.error('Check user badges error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
