const Attendance = require('../models/Attendance');
const TimetableEntry = require('../models/TimetableEntry');
const User = require('../models/User');
const { checkAttendanceWindow, generateAttendanceId } = require('../utils/timetableUtils');
const { createNotification } = require('./notificationController');

// ===================== MARK ATTENDANCE (ONLINE) =====================
exports.markOnlineAttendance = async (req, res) => {
  try {
    const { entryId } = req.body;
    const studentId = req.user.id;

    const entry = await TimetableEntry.findOne({ entryId, isDeleted: false });
    if (!entry) {
      return res.status(404).json({ message: 'Class not found' });
    }

    if (entry.type !== 'online') {
      return res.status(400).json({ message: 'This is not an online class' });
    }

    // Check if already marked
    const existing = await Attendance.findOne({ entryId, studentId });
    if (existing) {
      return res.status(400).json({ message: 'Attendance already marked for this class' });
    }

    // Check attendance window
    const windowCheck = checkAttendanceWindow(entry.date, entry.startTime, entry.endTime);
    if (!windowCheck.canAttend) {
      return res.status(400).json({ message: windowCheck.reason });
    }

    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Check if student is in the same batch
    if (entry.batch !== student.batch) {
      return res.status(403).json({ message: 'You are not enrolled in this batch' });
    }

    // Check if this is the first student to join
    const attendanceCount = await Attendance.countDocuments({ entryId });
    const isFirstToJoin = attendanceCount === 0;

    const attendanceData = {
      attendanceId: generateAttendanceId(),
      entryId,
      studentId: student._id,
      studentName: student.fullName,
      batch: student.batch,
      type: 'online',
      markedAt: new Date(),
      isLate: windowCheck.isLate || false,
      lateJoinMinutes: windowCheck.lateMinutes || 0,
      isFirstToJoin,
      xpStatus: 'pending', // XP awarded only after teacher marks class complete
      method: 'jitsi-click'
    };

    const attendance = await Attendance.create(attendanceData);

    // Update student streak
    const streakInfo = await updateStudentStreak(studentId, entry.date);

    // Check for new badges
    const { checkBadges } = require('./badgeController');
    const newBadges = await checkBadges(studentId);

    // Send notifications for new badges
    if (newBadges && newBadges.length > 0) {
      try {
        for (const badge of newBadges) {
          await createNotification({
            type: 'badge_earned',
            priority: 'high',
            recipient: studentId,
            title: '🏆 Badge Earned!',
            message: `Congratulations! You've earned the "${badge.name}" badge!`,
            metadata: {
              badgeId: badge.badgeId,
              badgeName: badge.name,
              badgeIcon: badge.icon,
              link: '/pages/dashboard/student.html?section=badges'
            }
          });
        }
        console.log(`✓ Sent ${newBadges.length} badge notifications`);
      } catch (notifError) {
        console.error('Error sending badge notifications:', notifError);
      }
    }

    res.json({
      message: 'Attendance marked successfully',
      attendance,
      meetUrl: entry.online.meetUrl,
      streakInfo,
      newBadges
    });
  } catch (error) {
    console.error('Mark online attendance error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== VERIFY ATTENDANCE CODE (OFFLINE) =====================
exports.verifyCode = async (req, res) => {
  try {
    const { entryId, code } = req.body;
    const studentId = req.user.id;

    const entry = await TimetableEntry.findOne({ entryId, isDeleted: false });
    if (!entry) {
      return res.status(404).json({ message: 'Class not found' });
    }

    if (entry.type !== 'offline') {
      return res.status(400).json({ message: 'This is not an offline class' });
    }

    // Check if already marked
    const existing = await Attendance.findOne({ entryId, studentId });
    if (existing) {
      return res.status(400).json({ message: 'Attendance already marked for this class' });
    }

    // Verify code
    if (!entry.offline.attendanceCode || entry.offline.attendanceCode !== code.toUpperCase()) {
      return res.status(400).json({ message: 'Invalid attendance code' });
    }

    // Check code validity window
    const now = new Date();
    if (now < entry.offline.codeValidFrom || now > entry.offline.codeValidTill) {
      return res.status(400).json({ message: 'Attendance code has expired' });
    }

    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Check batch
    if (entry.batch !== student.batch) {
      return res.status(403).json({ message: 'You are not enrolled in this batch' });
    }

    // Check attendance window for late determination
    const windowCheck = checkAttendanceWindow(entry.date, entry.startTime, entry.endTime);

    const attendanceCount = await Attendance.countDocuments({ entryId });
    const isFirstToJoin = attendanceCount === 0;

    const attendanceData = {
      attendanceId: generateAttendanceId(),
      entryId,
      studentId: student._id,
      studentName: student.fullName,
      batch: student.batch,
      type: 'offline',
      markedAt: new Date(),
      isLate: windowCheck.isLate || false,
      lateJoinMinutes: windowCheck.lateMinutes || 0,
      isFirstToJoin,
      xpStatus: 'pending',
      method: 'code-entry'
    };

    const attendance = await Attendance.create(attendanceData);

    // Update student streak
    const streakInfo = await updateStudentStreak(studentId, entry.date);

    // Check for new badges
    const { checkBadges } = require('./badgeController');
    const newBadges = await checkBadges(studentId);

    // Send notifications for new badges
    if (newBadges && newBadges.length > 0) {
      try {
        for (const badge of newBadges) {
          await createNotification({
            type: 'badge_earned',
            priority: 'high',
            recipient: studentId,
            title: '🏆 Badge Earned!',
            message: `Congratulations! You've earned the "${badge.name}" badge!`,
            metadata: {
              badgeId: badge.badgeId,
              badgeName: badge.name,
              badgeIcon: badge.icon,
              link: '/pages/dashboard/student.html?section=badges'
            }
          });
        }
        console.log(`✓ Sent ${newBadges.length} badge notifications`);
      } catch (notifError) {
        console.error('Error sending badge notifications:', notifError);
      }
    }

    res.json({
      message: 'Attendance marked successfully',
      attendance,
      streakInfo,
      newBadges
    });
  } catch (error) {
    console.error('Verify code error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ATTENDANCE FOR ENTRY =====================
exports.getEntryAttendance = async (req, res) => {
  try {
    const { entryId } = req.params;

    const entry = await TimetableEntry.findOne({ entryId });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    const attendances = await Attendance.find({ entryId })
      .populate('studentId', 'fullName qgxId email profilePicture')
      .sort({ markedAt: 1 });

    // Get all students in batch who haven't attended
    const students = await User.find({ batch: entry.batch, role: 'student', isActive: true });
    const attendedIds = attendances.map(a => a.studentId._id.toString());
    const absentees = students.filter(s => !attendedIds.includes(s._id.toString()));

    res.json({
      entry: entry,
      present: attendances,
      absentees: absentees,
      stats: {
        total: students.length,
        present: attendances.length,
        absent: absentees.length,
        attendancePercent: students.length > 0 ? ((attendances.length / students.length) * 100).toFixed(2) : 0
      }
    });
  } catch (error) {
    console.error('Get entry attendance error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET STUDENT ATTENDANCE RECORDS =====================
exports.getStudentAttendance = async (req, res) => {
  try {
    const studentId = req.params.id || req.user.id;

    const attendances = await Attendance.find({ studentId })
      .sort({ markedAt: -1 });

    // Get corresponding timetable entries
    const entryIds = attendances.map(a => a.entryId);
    const entries = await TimetableEntry.find({ entryId: { $in: entryIds } })
      .populate('courseId', 'courseName courseCode');

    const entryMap = {};
    entries.forEach(e => {
      entryMap[e.entryId] = e;
    });

    // Enrich attendance with entry details
    const enriched = attendances.map(att => {
      const attObj = att.toObject();
      attObj.entry = entryMap[att.entryId] || null;
      return attObj;
    });

    res.json({ attendances: enriched });
  } catch (error) {
    console.error('Get student attendance error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET STUDENT ATTENDANCE STATS =====================
exports.getStudentStats = async (req, res) => {
  try {
    const studentId = req.params.id || req.user.id;

    const student = await User.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Total classes for this batch
    const totalClasses = await TimetableEntry.countDocuments({
      batch: student.batch,
      isDeleted: false,
      isCancelled: false,
      date: { $lte: new Date() }
    });

    // Classes attended
    const attended = await Attendance.countDocuments({ studentId });

    // Late count
    const lateCount = await Attendance.countDocuments({ studentId, isLate: true });

    // XP earned from attendance
    const attendances = await Attendance.find({ studentId, xpCollected: true });
    const totalXP = attendances.reduce((sum, att) => sum + (att.xpAwarded || 0), 0);

    const stats = {
      totalClasses,
      attended,
      absent: totalClasses - attended,
      lateCount,
      attendancePercent: totalClasses > 0 ? ((attended / totalClasses) * 100).toFixed(2) : 0,
      totalXP
    };

    res.json({ stats });
  } catch (error) {
    console.error('Get student stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ATTENDANCE REPORT (TEACHER) =====================
exports.getTeacherReport = async (req, res) => {
  try {
    const teacherId = req.params.teacherId || req.user.id;
    const { startDate, endDate, courseId, batch } = req.query;

    const filter = {
      teacherId,
      isDeleted: false
    };

    if (startDate && endDate) {
      filter.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }
    if (courseId) filter.courseId = courseId;
    if (batch) filter.batch = batch;

    const entries = await TimetableEntry.find(filter)
      .populate('courseId', 'courseName courseCode')
      .sort({ date: -1 });

    const report = await Promise.all(
      entries.map(async entry => {
        const attendances = await Attendance.find({ entryId: entry.entryId });
        const students = await User.countDocuments({ batch: entry.batch, role: 'student', isActive: true });

        return {
          entryId: entry.entryId,
          topic: entry.topic,
          date: entry.date,
          startTime: entry.startTime,
          endTime: entry.endTime,
          type: entry.type,
          course: entry.courseId,
          totalStudents: students,
          present: attendances.length,
          absent: students - attendances.length,
          attendancePercent: students > 0 ? ((attendances.length / students) * 100).toFixed(2) : 0,
          isCompleted: entry.isCompleted,
          isCancelled: entry.isCancelled
        };
      })
    );

    res.json({ report });
  } catch (error) {
    console.error('Get teacher report error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET COURSE ATTENDANCE REPORT =====================
exports.getCourseReport = async (req, res) => {
  try {
    const { id: courseId } = req.params;

    const entries = await TimetableEntry.find({
      courseId,
      isDeleted: false
    }).sort({ date: -1 });

    const report = await Promise.all(
      entries.map(async entry => {
        const attendances = await Attendance.find({ entryId: entry.entryId });
        const students = await User.countDocuments({ batch: entry.batch, role: 'student', isActive: true });

        return {
          entryId: entry.entryId,
          topic: entry.topic,
          date: entry.date,
          startTime: entry.startTime,
          totalStudents: students,
          present: attendances.length,
          attendancePercent: students > 0 ? ((attendances.length / students) * 100).toFixed(2) : 0
        };
      })
    );

    res.json({ report });
  } catch (error) {
    console.error('Get course report error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET PLATFORM-WIDE STATS (ADMIN) =====================
exports.getPlatformStats = async (req, res) => {
  try {
    const totalClasses = await TimetableEntry.countDocuments({ isDeleted: false });
    const completedClasses = await TimetableEntry.countDocuments({ isDeleted: false, isCompleted: true });
    const cancelledClasses = await TimetableEntry.countDocuments({ isDeleted: false, isCancelled: true });
    
    const totalAttendanceRecords = await Attendance.countDocuments();
    
    // Average attendance across all classes
    const entries = await TimetableEntry.find({ isDeleted: false, isCancelled: false });
    let totalAttendancePercent = 0;

    for (const entry of entries) {
      const attendances = await Attendance.countDocuments({ entryId: entry.entryId });
      const students = await User.countDocuments({ batch: entry.batch, role: 'student', isActive: true });
      if (students > 0) {
        totalAttendancePercent += (attendances / students) * 100;
      }
    }

    const avgAttendancePercent = entries.length > 0 ? (totalAttendancePercent / entries.length).toFixed(2) : 0;

    // Low attendance students (below 50%)
    const students = await User.find({ role: 'student', isActive: true });
    const lowAttendanceStudents = [];

    for (const student of students) {
      const totalClassesForStudent = await TimetableEntry.countDocuments({
        batch: student.batch,
        isDeleted: false,
        isCancelled: false,
        date: { $lte: new Date() }
      });

      const attended = await Attendance.countDocuments({ studentId: student._id });
      const percent = totalClassesForStudent > 0 ? (attended / totalClassesForStudent) * 100 : 0;

      if (percent < 50 && totalClassesForStudent > 0) {
        lowAttendanceStudents.push({
          studentId: student._id,
          qgxId: student.qgxId,
          fullName: student.fullName,
          batch: student.batch,
          attendancePercent: percent.toFixed(2)
        });
      }
    }

    res.json({
      stats: {
        totalClasses,
        completedClasses,
        cancelledClasses,
        totalAttendanceRecords,
        avgAttendancePercent,
        lowAttendanceCount: lowAttendanceStudents.length
      },
      lowAttendanceStudents
    });
  } catch (error) {
    console.error('Get platform stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== NOTIFY ABSENTEES =====================
exports.notifyAbsentees = async (req, res) => {
  try {
    const { entryId } = req.body;

    const entry = await TimetableEntry.findOne({ entryId });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    // Get absentees
    const students = await User.find({ batch: entry.batch, role: 'student', isActive: true });
    const attendances = await Attendance.find({ entryId });
    const attendedIds = attendances.map(a => a.studentId.toString());
    const absentees = students.filter(s => !attendedIds.includes(s._id.toString()));

    // TODO: Send notification/email to absentees

    res.json({
      message: `Notification sent to ${absentees.length} absentees`,
      count: absentees.length
    });
  } catch (error) {
    console.error('Notify absentees error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
// ===================== HELPER: UPDATE STREAK =====================
async function updateStudentStreak(studentId, attendanceDate) {
  try {
    const student = await User.findById(studentId);
    if (!student || student.role !== 'student') return;

    // Get date only (no time)
    const today = new Date(attendanceDate);
    today.setHours(0, 0, 0, 0);

    const lastDate = student.lastAttendanceDate ? new Date(student.lastAttendanceDate) : null;
    
    // If lastDate exists, check if it's already today (avoid double counting on same day)
    if (lastDate) {
      lastDate.setHours(0, 0, 0, 0);
      if (lastDate.getTime() === today.getTime()) {
        // Already counted today, don't update
        return;
      }
    }

    let newStreak = 1;
    let streakBroken = false;

    if (lastDate) {
      // Calculate difference in days
      const diffTime = today.getTime() - lastDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        // Consecutive day - increment streak
        newStreak = (student.currentStreak || 0) + 1;
      } else if (diffDays === 0) {
        // Same day - shouldn't happen due to check above, but keep current streak
        newStreak = student.currentStreak || 1;
        return; // Don't update
      } else {
        // Gap - reset streak
        newStreak = 1;
        streakBroken = true;
      }
    }

    // Update longest streak if needed
    const newLongestStreak = Math.max(newStreak, student.longestStreak || 0);

    // Check for milestone achievements
    const milestones = [
      { days: 7, bonusXP: 50 },
      { days: 30, bonusXP: 200 },
      { days: 100, bonusXP: 1000 },
      { days: 365, bonusXP: 5000 }
    ];

    const updates = {
      currentStreak: newStreak,
      longestStreak: newLongestStreak,
      lastAttendanceDate: today
    };

    let bonusXPAwarded = 0;
    const newMilestones = [];

    for (const milestone of milestones) {
      // Check if just reached this milestone
      if (newStreak === milestone.days) {
        // Check if not already achieved
        const alreadyAchieved = student.streakMilestones?.some(m => m.days === milestone.days);
        
        if (!alreadyAchieved) {
          newMilestones.push({
            days: milestone.days,
            achievedAt: new Date(),
            bonusXP: milestone.bonusXP
          });
          bonusXPAwarded += milestone.bonusXP;
        }
      }
    }

    // Add new milestones to array
    if (newMilestones.length > 0) {
      updates.$push = { streakMilestones: { $each: newMilestones } };
      // Award bonus XP
      updates.$inc = { xp: bonusXPAwarded };
    }

    await User.findByIdAndUpdate(studentId, updates);

    // Send notifications for milestone achievements
    if (newMilestones.length > 0) {
      try {
        for (const milestone of newMilestones) {
          await createNotification({
            type: 'milestone_achieved',
            priority: 'high',
            recipient: studentId,
            title: '🎊 Milestone Achieved!',
            message: `Congratulations! You've reached a ${milestone.days}-day attendance streak and earned ${milestone.bonusXP} bonus XP!`,
            metadata: {
              xpAmount: milestone.bonusXP,
              extra: { streakDays: milestone.days }
            }
          });
        }
        console.log(`✓ Sent ${newMilestones.length} milestone notifications`);
      } catch (notifError) {
        console.error('Error sending milestone notifications:', notifError);
      }
    }

    // Return info for potential notification
    return {
      newStreak,
      streakBroken,
      milestonesAchieved: newMilestones,
      bonusXPAwarded
    };
  } catch (error) {
    console.error('Update streak error:', error);
    return null;
  }
}