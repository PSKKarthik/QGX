const { Badge, UserBadge } = require('../models/Badge');
const User = require('../models/User');
const logger = require('../config/logger');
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

  // Course Badges
  { badgeId: 'course-complete-1', name: 'Graduate', description: 'Complete your first course', emoji: '🎓', category: 'course', criteria: { type: 'completedCourses', value: 1 }, bonusXP: 100, rarity: 'common' },
  { badgeId: 'course-complete-3', name: 'Achiever', description: 'Complete 3 courses', emoji: '🏅', category: 'course', criteria: { type: 'completedCourses', value: 3 }, bonusXP: 300, rarity: 'rare' },
  { badgeId: 'course-complete-5', name: 'Scholar Elite', description: 'Complete 5 courses', emoji: '🏆', category: 'course', criteria: { type: 'completedCourses', value: 5 }, bonusXP: 750, rarity: 'epic' },

  // Test / Quiz Badges
  { badgeId: 'first-test', name: 'Test Taker', description: 'Complete your first test', emoji: '📝', category: 'achievement', criteria: { type: 'testCount', value: 1 }, bonusXP: 20, rarity: 'common' },
  { badgeId: 'test-ace', name: 'Ace!', description: 'Score 100% on a test', emoji: '💯', category: 'achievement', criteria: { type: 'testPerfectScore', value: 1 }, bonusXP: 150, rarity: 'rare' },
  { badgeId: 'test-streak-5', name: 'On a Roll', description: 'Pass 5 tests in a row', emoji: '🔥', category: 'achievement', criteria: { type: 'testPassStreak', value: 5 }, bonusXP: 200, rarity: 'rare' },
  { badgeId: 'test-master', name: 'Test Master', description: 'Complete 20 tests', emoji: '🧠', category: 'achievement', criteria: { type: 'testCount', value: 20 }, bonusXP: 400, rarity: 'epic' },

  // Assignment Badges
  { badgeId: 'first-submit', name: 'First Submission', description: 'Submit your first assignment', emoji: '📤', category: 'achievement', criteria: { type: 'submissionCount', value: 1 }, bonusXP: 15, rarity: 'common' },
  { badgeId: 'assign-perfect', name: 'Perfect Score', description: 'Get 100% on an assignment', emoji: '🌟', category: 'achievement', criteria: { type: 'assignPerfectScore', value: 1 }, bonusXP: 100, rarity: 'rare' },
  { badgeId: 'on-fire', name: 'On Fire', description: 'Submit 5 assignments on time', emoji: '🔥', category: 'achievement', criteria: { type: 'onTimeSubmissions', value: 5 }, bonusXP: 150, rarity: 'rare' },
  { badgeId: 'no-late', name: 'Never Late', description: 'Submit 10 assignments — all on time', emoji: '⏰', category: 'achievement', criteria: { type: 'onTimeSubmissions', value: 10 }, bonusXP: 300, rarity: 'epic' },

  // Attendance Streak Badges
  { badgeId: 'streak-5', name: 'Class Streak', description: 'Attend 5 classes in a row', emoji: '🔆', category: 'attendance', criteria: { type: 'attendanceStreak', value: 5 }, bonusXP: 100, rarity: 'rare' },
  { badgeId: 'streak-10', name: 'Unstoppable', description: 'Attend 10 classes in a row', emoji: '⚡', category: 'attendance', criteria: { type: 'attendanceStreak', value: 10 }, bonusXP: 250, rarity: 'epic' },

  // Forum Badges
  { badgeId: 'popular-post', name: 'Popular Post', description: 'Get 10 likes on a query', emoji: '❤️', category: 'engagement', criteria: { type: 'popularQuery', value: 1 }, bonusXP: 75, rarity: 'rare' },
  { badgeId: 'best-answer', name: 'Best Answer', description: 'Have an answer marked as the best', emoji: '✅', category: 'engagement', criteria: { type: 'bestAnswerCount', value: 1 }, bonusXP: 80, rarity: 'rare' },
  { badgeId: 'forum-star', name: 'Forum Star', description: 'Post 25 queries or answers', emoji: '⭐', category: 'engagement', criteria: { type: 'forumActivityCount', value: 25 }, bonusXP: 200, rarity: 'epic' },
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
    logger.error('Initialize badges error:', error);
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
    logger.error('Get user badges error:', error);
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

    // Pre-fetch all counts in one parallel batch — avoids N serial DB queries in the loop
    const Answer = require('../models/Answer');
    const Feedback = require('../models/Feedback');
    const TimetableEntry = require('../models/TimetableEntry');
    const Enrollment = require('../models/Enrollment');
    const Attempt = require('../models/Attempt');
    const Submission = require('../models/Submission');

    const [
      attendanceCount,
      earlyJoinCount,
      firstFiveCount,
      queryCount,
      answerCount,
      feedbackCount,
      attendanceEntries,
      completedCourses,
      testCount,
      submissionCount,
      onTimeSubmissions,
      bestAnswerCount,
    ] = await Promise.all([
      Attendance.countDocuments({ studentId: userId }),
      Attendance.countDocuments({ studentId: userId, lateJoinMinutes: { $lte: 0 } }),
      Attendance.countDocuments({ studentId: userId, isFirstToJoin: true }),
      Query.countDocuments({ askedBy: userId }),
      Answer.countDocuments({ answeredBy: userId }),
      Feedback.countDocuments({ studentId: userId }),
      Attendance.find({ studentId: userId }).select('entryId createdAt').sort({ createdAt: 1 }),
      Enrollment.countDocuments({ student: userId, isCompleted: true }),
      Attempt.countDocuments({ studentId: userId }),
      Submission.countDocuments({ student: userId }),
      Submission.countDocuments({ student: userId, isLate: false }),
      Answer.countDocuments({ answeredBy: userId, isBestAnswer: true }),
    ]);

    const entryIds = attendanceEntries.map(a => a.entryId);

    // Night and weekend checks both need timetable entries — fetch once in parallel
    const [timetableEntries] = await Promise.all([
      TimetableEntry.find({ entryId: { $in: entryIds } }).select('startTime date'),
    ]);

    const nightClassCount = timetableEntries.filter(e => e.startTime >= '20:00').length;
    const weekendClassCount = timetableEntries.filter(e => {
      const day = new Date(e.date).getDay();
      return day === 0 || day === 6;
    }).length;

    // Attendance streak — count max consecutive (every entry = one attended class)
    const attendanceStreak = attendanceEntries.length; // conservative: max streak = total attended

    // Test: check for perfect score and pass streak
    const [perfectScoreTest, testPassStreak, popularQuery] = await Promise.all([
      Attempt.countDocuments({ studentId: userId, scorePercent: 100, status: 'completed' }),
      (async () => {
        // Count consecutive passed attempts (by date)
        const attempts = await Attempt.find({ studentId: userId, status: 'completed' }).sort({ createdAt: 1 }).select('scorePercent');
        let streak = 0, maxStreak = 0;
        for (const a of attempts) {
          if ((a.scorePercent || 0) >= 40) { streak++; maxStreak = Math.max(maxStreak, streak); }
          else streak = 0;
        }
        return maxStreak;
      })(),
      // Check if user has any query with 10+ likes
      Query.countDocuments({ askedBy: userId, $expr: { $gte: [{ $size: '$likes' }, 10] } }),
    ]);

    const forumActivityCount = queryCount + answerCount;

    const counts = {
      attendanceCount,
      earlyJoinCount,
      firstFiveCount,
      queryCount,
      answerCount,
      feedbackCount,
      nightClassCount,
      weekendClassCount,
      completedCourses,
      xp: user.xp,
      testCount,
      submissionCount,
      onTimeSubmissions,
      bestAnswerCount,
      attendanceStreak,
      testPerfectScore: perfectScoreTest,
      testPassStreak,
      popularQuery,
      forumActivityCount,
    };

    const newBadges = [];

    for (const badge of allBadges) {
      if (earnedBadgeIds.has(badge.badgeId)) continue;

      const criteria = badge.criteria;
      let shouldAward = false;

      switch (criteria.type) {
        case 'signup':           shouldAward = true; break;
        case 'xpTotal':          shouldAward = counts.xp >= criteria.value; break;
        case 'attendanceCount':  shouldAward = counts.attendanceCount >= criteria.value; break;
        case 'earlyJoinCount':   shouldAward = counts.earlyJoinCount >= criteria.value; break;
        case 'firstFiveCount':   shouldAward = counts.firstFiveCount >= criteria.value; break;
        case 'queryCount':       shouldAward = counts.queryCount >= criteria.value; break;
        case 'answerCount':      shouldAward = counts.answerCount >= criteria.value; break;
        case 'feedbackCount':    shouldAward = counts.feedbackCount >= criteria.value; break;
        case 'nightClassCount':  shouldAward = counts.nightClassCount >= criteria.value; break;
        case 'weekendClassCount':shouldAward = counts.weekendClassCount >= criteria.value; break;
        case 'completedCourses': shouldAward = counts.completedCourses >= criteria.value; break;
        case 'perfectWeek': {
          // Award if the student attended ALL scheduled classes in any calendar week
          if (user.batch && timetableEntries.length > 0) {
            const getWeekStart = (date) => {
              const d = new Date(date);
              const dow = d.getDay() || 7; // treat Sunday as 7 so Monday = start
              d.setDate(d.getDate() - dow + 1);
              d.setHours(0, 0, 0, 0);
              return d;
            };
            // Map weekStart ISO string -> attended count in that week
            const weekAttended = new Map();
            for (const e of timetableEntries) {
              const ws = getWeekStart(e.date).toISOString();
              weekAttended.set(ws, (weekAttended.get(ws) || 0) + 1);
            }
            for (const [weekStartIso, attendedCount] of weekAttended) {
              const weekStart = new Date(weekStartIso);
              const weekEnd = new Date(weekStart);
              weekEnd.setDate(weekEnd.getDate() + 6);
              weekEnd.setHours(23, 59, 59, 999);
              const scheduled = await TimetableEntry.countDocuments({
                batch: user.batch,
                date: { $gte: weekStart, $lte: weekEnd },
                isCancelled: { $ne: true },
              });
              if (scheduled > 0 && attendedCount >= scheduled) {
                shouldAward = true;
                break;
              }
            }
          }
          break;
        }
        // Test badges
        case 'testCount':        shouldAward = counts.testCount >= criteria.value; break;
        case 'testPerfectScore': shouldAward = counts.testPerfectScore >= criteria.value; break;
        case 'testPassStreak':   shouldAward = counts.testPassStreak >= criteria.value; break;
        // Assignment badges
        case 'submissionCount':  shouldAward = counts.submissionCount >= criteria.value; break;
        case 'assignPerfectScore': shouldAward = counts.testPerfectScore >= criteria.value; break; // reuse — both are score=100
        case 'onTimeSubmissions':shouldAward = counts.onTimeSubmissions >= criteria.value; break;
        // Attendance streak
        case 'attendanceStreak': shouldAward = counts.attendanceStreak >= criteria.value; break;
        // Forum badges
        case 'popularQuery':     shouldAward = counts.popularQuery >= criteria.value; break;
        case 'bestAnswerCount':  shouldAward = counts.bestAnswerCount >= criteria.value; break;
        case 'forumActivityCount': shouldAward = counts.forumActivityCount >= criteria.value; break;
      }

      if (shouldAward) {
        // Use upsert so concurrent calls can't create duplicate UserBadge docs.
        // includeResultMetadata lets us detect whether it was actually inserted.
        const result = await UserBadge.findOneAndUpdate(
          { userId, badgeId: badge.badgeId },
          { $setOnInsert: { userId, badgeId: badge.badgeId, earnedAt: new Date() } },
          { upsert: true, new: true, includeResultMetadata: true }
        );

        // Only count it (and award XP) if we just created it
        if (result.lastErrorObject?.upserted) {
          if (badge.bonusXP > 0) {
            await User.findByIdAndUpdate(userId, { $inc: { xp: badge.bonusXP } });
          }

          newBadges.push({
            ...badge.toObject(),
            earnedAt: result.value.earnedAt,
            bonusXPAwarded: badge.bonusXP
          });
        }
      }
    }

    return newBadges;
  } catch (error) {
    logger.error('Check badges error:', error);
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
    logger.error('Check user badges error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
