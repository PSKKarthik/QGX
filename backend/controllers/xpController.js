// ===================== CALCULATE XP =====================
function calculateXP(submission, assignment) {
  let xp = assignment.xpValue;
  const breakdown = {
    base: xp,
    lateDeduction: 0,
    perfectBonus: 0,
    firstAttemptBonus: 0,
    resubmitDeduction: 0,
    total: 0,
  };

  // Late penalty (25% default)
  if (submission.isLate && assignment.allowLate) {
    breakdown.lateDeduction = Math.round((xp * assignment.latePenaltyPercent) / 100);
    xp -= breakdown.lateDeduction;
  }

  // Perfect score bonus (+100)
  if (submission.totalScore === assignment.maxMarks) {
    breakdown.perfectBonus = 100;
    xp += 100;
  }

  // First attempt bonus (+50)
  if (submission.attemptNumber === 1) {
    breakdown.firstAttemptBonus = 50;
    xp += 50;
  }

  // Resubmission penalty (-50)
  if (submission.attemptNumber > 1) {
    breakdown.resubmitDeduction = 50;
    xp -= 50;
  }

  // Minimum floor (100 XP)
  xp = Math.max(xp, 100);
  breakdown.total = xp;

  return breakdown;
}

// ===================== GET STUDENT XP =====================
async function getStudentXP(studentId) {
  const User = require('../models/User');
  const student = await User.findById(studentId).select('xp courseXP badges');
  if (!student) return null;

  const level = getLevel(student.xp);
  return {
    globalXP: student.xp,
    level,
    courseXP: student.courseXP,
    badges: student.badges,
  };
}

// ===================== GET LEVEL FROM XP =====================
function getLevel(xp) {
  if (xp < 500) return { icon: '🌱', name: 'Beginner', levelNum: 1 };
  if (xp < 1000) return { icon: '⭐', name: 'Learner', levelNum: 2 };
  if (xp < 2000) return { icon: '🔥', name: 'Scholar', levelNum: 3 };
  if (xp < 4000) return { icon: '💎', name: 'Expert', levelNum: 4 };
  if (xp < 8000) return { icon: '🚀', name: 'Master', levelNum: 5 };
  return { icon: '👑', name: 'Legend', levelNum: 6 };
}

// ===================== GET LEADERBOARD (GLOBAL) =====================
async function getGlobalLeaderboard(page = 1, limit = 50) {
  const User = require('../models/User');
  const skip = (page - 1) * limit;

  const students = await User.find({
    role: 'student',
    isDeleted: false,
  })
    .select('fullName qgxId xp badges')
    .sort({ xp: -1 })
    .skip(skip)
    .limit(limit);

  const total = await User.countDocuments({
    role: 'student',
    isDeleted: false,
  });

  const leaderboard = students.map((s, index) => ({
    rank: skip + index + 1,
    name: s.fullName,
    qgxId: s.qgxId,
    xp: s.xp,
    level: getLevel(s.xp),
    badges: s.badges,
  }));

  return {
    leaderboard,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

// ===================== GET LEADERBOARD (PER COURSE) =====================
async function getCourseLeaderboard(courseId, page = 1, limit = 50) {
  const User = require('../models/User');
  const skip = (page - 1) * limit;

  const students = await User.find({
    role: 'student',
    isDeleted: false,
    'courseXP.courseId': courseId,
  })
    .select('fullName qgxId courseXP badges')
    .sort({ 'courseXP.totalXP': -1 })
    .skip(skip)
    .limit(limit);

  const total = await User.countDocuments({
    role: 'student',
    isDeleted: false,
    'courseXP.courseId': courseId,
  });

  const leaderboard = students.map((s, index) => {
    const courseXP = s.courseXP.find((c) => c.courseId && c.courseId.toString() === courseId.toString());
    return {
      rank: skip + index + 1,
      name: s.fullName,
      qgxId: s.qgxId,
      xp: courseXP ? courseXP.totalXP : 0,
      level: getLevel(courseXP ? courseXP.totalXP : 0),
      badges: s.badges,
    };
  });

  return {
    leaderboard,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

module.exports = {
  calculateXP,
  getStudentXP,
  getLevel,
  getGlobalLeaderboard,
  getCourseLeaderboard,
};
