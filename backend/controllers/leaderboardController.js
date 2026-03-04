const User = require('../models/User');
const Attempt = require('../models/Attempt');
const Test = require('../models/Test');

// Get XP leaderboard
exports.getXPLeaderboard = async (req, res) => {
  try {
    const { batch, courseId, limit = 50 } = req.query;
    
    const query = { role: 'student' };
    
    // Filter by batch if provided
    if (batch) {
      query.batch = batch;
    }
    
    // Get top students by XP
    const students = await User.find(query)
      .select('name qgxId email batch totalXP profilePicture')
      .sort({ totalXP: -1 })
      .limit(parseInt(limit));
    
    const leaderboard = students.map((student, index) => ({
      rank: index + 1,
      student: {
        id: student._id,
        name: student.name,
        qgxId: student.qgxId,
        batch: student.batch,
        profilePicture: student.profilePicture
      },
      totalXP: student.totalXP || 0
    }));
    
    res.json({ leaderboard });
  } catch (error) {
    console.error('Error fetching XP leaderboard:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get student's XP breakdown
exports.getStudentXPBreakdown = async (req, res) => {
  try {
    const { studentId } = req.params;
    const userId = req.user.userId;
    const userRole = req.user.role;
    
    // Students can only view their own XP, teachers can view anyone's
    if (userRole === 'student' && studentId !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    const student = await User.findById(studentId)
      .select('name qgxId totalXP batch');
    
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    
    // Get all completed attempts with XP
    const attempts = await Attempt.find({
      studentId,
      submittedAt: { $ne: null },
      xpStatus: { $in: ['awarded', 'collected'] }
    })
    .populate('testId', 'testName courseId')
    .sort({ submittedAt: -1 });
    
    const breakdown = {
      student: {
        name: student.name,
        qgxId: student.qgxId,
        batch: student.batch,
        totalXP: student.totalXP || 0
      },
      sources: {
        tests: {
          totalXP: attempts.reduce((sum, a) => sum + (a.xpAwarded || 0), 0),
          count: attempts.length,
          attempts: attempts.map(a => ({
            testName: a.testId.testName,
            attemptId: a.attemptId,
            submittedAt: a.submittedAt,
            xpAwarded: a.xpAwarded,
            xpBreakdown: a.xpBreakdown,
            rank: a.rank,
            scorePercent: a.scorePercent
          }))
        }
      },
      rank: await calculateStudentRank(studentId, student.batch),
      percentile: await calculatePercentile(studentId, student.batch)
    };
    
    res.json(breakdown);
  } catch (error) {
    console.error('Error fetching XP breakdown:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Calculate student's rank in batch
async function calculateStudentRank(studentId, batch) {
  const student = await User.findById(studentId);
  if (!student) return null;
  
  const higherXP = await User.countDocuments({
    role: 'student',
    batch: batch,
    totalXP: { $gt: student.totalXP || 0 }
  });
  
  return higherXP + 1;
}

// Calculate percentile
async function calculatePercentile(studentId, batch) {
  const student = await User.findById(studentId);
  if (!student) return null;
  
  const totalStudents = await User.countDocuments({
    role: 'student',
    batch: batch
  });
  
  const lowerXP = await User.countDocuments({
    role: 'student',
    batch: batch,
    totalXP: { $lt: student.totalXP || 0 }
  });
  
  return totalStudents > 0 ? Math.round((lowerXP / totalStudents) * 100) : 0;
}

// Get test-specific leaderboard
exports.getTestLeaderboard = async (req, res) => {
  try {
    const { testId } = req.params;
    const { limit = 50 } = req.query;
    
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    const attempts = await Attempt.find({
      testId,
      submittedAt: { $ne: null }
    })
    .populate('studentId', 'name qgxId batch profilePicture')
    .sort({ totalScore: -1, submittedAt: 1 })
    .limit(parseInt(limit));
    
    const leaderboard = attempts.map((attempt, index) => ({
      rank: index + 1,
      student: {
        id: attempt.studentId._id,
        name: attempt.studentName,
        qgxId: attempt.studentQgxId,
        batch: attempt.studentId.batch,
        profilePicture: attempt.studentId.profilePicture
      },
      attemptId: attempt.attemptId,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      scorePercent: attempt.scorePercent,
      xpAwarded: attempt.xpAwarded,
      submittedAt: attempt.submittedAt,
      timeSpentSeconds: attempt.timeSpentSeconds,
      isPassed: attempt.isPassed,
      cheatLevel: attempt.cheatLevel
    }));
    
    res.json({
      test: {
        testName: test.testName,
        totalMarks: test.totalMarks
      },
      leaderboard
    });
  } catch (error) {
    console.error('Error fetching test leaderboard:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get XP statistics for a batch
exports.getBatchXPStats = async (req, res) => {
  try {
    const { batch } = req.params;
    const userId = req.user.userId;
    const userRole = req.user.role;
    
    // Only teachers and admins can view batch stats
    if (userRole !== 'teacher' && userRole !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    const students = await User.find({
      role: 'student',
      batch: batch
    }).select('totalXP');
    
    if (students.length === 0) {
      return res.status(404).json({ message: 'No students found in this batch' });
    }
    
    const xpValues = students.map(s => s.totalXP || 0);
    
    const stats = {
      batch,
      totalStudents: students.length,
      totalXP: xpValues.reduce((a, b) => a + b, 0),
      averageXP: xpValues.reduce((a, b) => a + b, 0) / students.length,
      medianXP: calculateMedian(xpValues),
      highestXP: Math.max(...xpValues),
      lowestXP: Math.min(...xpValues),
      distribution: {
        '0-100': xpValues.filter(xp => xp < 100).length,
        '100-500': xpValues.filter(xp => xp >= 100 && xp < 500).length,
        '500-1000': xpValues.filter(xp => xp >= 500 && xp < 1000).length,
        '1000-2000': xpValues.filter(xp => xp >= 1000 && xp < 2000).length,
        '2000+': xpValues.filter(xp => xp >= 2000).length
      }
    };
    
    res.json(stats);
  } catch (error) {
    console.error('Error fetching batch XP stats:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Calculate median
function calculateMedian(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

// Award bonus XP (teacher action)
exports.awardBonusXP = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { amount, reason } = req.body;
    const userId = req.user.userId;
    const userRole = req.user.role;
    
    // Only teachers and admins can award bonus XP
    if (userRole !== 'teacher' && userRole !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Invalid XP amount' });
    }
    
    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    
    student.totalXP = (student.totalXP || 0) + amount;
    await student.save();
    
    res.json({
      message: 'Bonus XP awarded successfully',
      student: {
        name: student.name,
        qgxId: student.qgxId,
        newTotalXP: student.totalXP
      },
      awarded: {
        amount,
        reason: reason || 'Bonus XP awarded by teacher'
      }
    });
  } catch (error) {
    console.error('Error awarding bonus XP:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
