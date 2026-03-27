const Attendance = require('../models/Attendance');
const logger = require('../config/logger');
const TimetableEntry = require('../models/TimetableEntry');
const User = require('../models/User');
const Feedback = require('../models/Feedback');
const Query = require('../models/Query');
const Answer = require('../models/Answer');

// ===================== ATTENDANCE OVERVIEW =====================
exports.getAttendanceOverview = async (req, res) => {
  try {
    const { teacherId, startDate, endDate, batch, courseId } = req.query;

    // Build filter
    const filter = {
      isDeleted: false,
      isCancelled: false
    };

    if (teacherId) filter.teacherId = teacherId;
    if (batch) filter.batch = batch;
    if (courseId) filter.courseId = courseId;
    if (startDate && endDate) {
      filter.date = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    }

    // Get all matching timetable entries
    const entries = await TimetableEntry.find(filter)
      .populate('courseId', 'courseName courseCode')
      .sort({ date: 1 });

    // Calculate statistics
    let totalClasses = 0;
    let completedClasses = 0;
    let totalStudentSlots = 0;
    let totalAttendances = 0;
    let totalLateJoins = 0;
    let totalOnTime = 0;
    let totalFirstToJoin = 0;

    const dailyStats = {};

    for (const entry of entries) {
      if (entry.isCompleted) {
        completedClasses++;
        
        // Count students in batch
        const studentCount = await User.countDocuments({
          batch: entry.batch,
          role: 'student',
          isActive: true
        });

        // Get attendance records
        const attendances = await Attendance.find({ entryId: entry.entryId });

        totalClasses++;
        totalStudentSlots += studentCount;
        totalAttendances += attendances.length;

        // Count late joins, on-time, first-to-join
        attendances.forEach(att => {
          if (att.lateJoinMinutes > 5) {
            totalLateJoins++;
          } else {
            totalOnTime++;
          }
          if (att.isFirstToJoin) {
            totalFirstToJoin++;
          }
        });

        // Daily aggregation
        const dateKey = entry.date.toISOString().split('T')[0];
        if (!dailyStats[dateKey]) {
          dailyStats[dateKey] = {
            date: dateKey,
            classes: 0,
            expectedStudents: 0,
            actualAttendances: 0,
            lateJoins: 0
          };
        }

        dailyStats[dateKey].classes++;
        dailyStats[dateKey].expectedStudents += studentCount;
        dailyStats[dateKey].actualAttendances += attendances.length;
        dailyStats[dateKey].lateJoins += attendances.filter(a => a.lateJoinMinutes > 5).length;
      }
    }

    // Calculate percentages
    const overallAttendancePercent = totalStudentSlots > 0
      ? ((totalAttendances / totalStudentSlots) * 100).toFixed(2)
      : 0;

    const lateJoinPercent = totalAttendances > 0
      ? ((totalLateJoins / totalAttendances) * 100).toFixed(2)
      : 0;

    const onTimePercent = totalAttendances > 0
      ? ((totalOnTime / totalAttendances) * 100).toFixed(2)
      : 0;

    // Convert daily stats to array and add percentages
    const trendData = Object.values(dailyStats).map(day => ({
      ...day,
      attendancePercent: day.expectedStudents > 0
        ? ((day.actualAttendances / day.expectedStudents) * 100).toFixed(2)
        : 0,
      lateJoinPercent: day.actualAttendances > 0
        ? ((day.lateJoins / day.actualAttendances) * 100).toFixed(2)
        : 0
    }));

    res.json({
      overview: {
        totalClasses: completedClasses,
        totalStudentSlots,
        totalAttendances,
        overallAttendancePercent: parseFloat(overallAttendancePercent),
        totalLateJoins,
        lateJoinPercent: parseFloat(lateJoinPercent),
        totalOnTime,
        onTimePercent: parseFloat(onTimePercent),
        totalFirstToJoin
      },
      trendData
    });
  } catch (error) {
    logger.error('Get attendance overview error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== BATCH COMPARISON =====================
exports.getBatchComparison = async (req, res) => {
  try {
    const { startDate, endDate, courseId } = req.query;

    // Get all active batches
    const batches = await User.distinct('batch', { role: 'student', isActive: true });

    const batchData = [];

    for (const batch of batches) {
      const filter = {
        batch,
        isDeleted: false,
        isCancelled: false,
        isCompleted: true
      };

      if (courseId) filter.courseId = courseId;
      if (startDate && endDate) {
        filter.date = {
          $gte: new Date(startDate),
          $lte: new Date(endDate)
        };
      }

      const entries = await TimetableEntry.find(filter);
      const studentCount = await User.countDocuments({ batch, role: 'student', isActive: true });

      let totalAttendances = 0;
      let totalLateJoins = 0;
      let totalXPAwarded = 0;

      for (const entry of entries) {
        const attendances = await Attendance.find({ entryId: entry.entryId });
        totalAttendances += attendances.length;
        totalLateJoins += attendances.filter(a => a.lateJoinMinutes > 5).length;
        totalXPAwarded += attendances.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);
      }

      const expectedAttendances = entries.length * studentCount;
      const attendancePercent = expectedAttendances > 0
        ? ((totalAttendances / expectedAttendances) * 100).toFixed(2)
        : 0;

      const lateJoinPercent = totalAttendances > 0
        ? ((totalLateJoins / totalAttendances) * 100).toFixed(2)
        : 0;

      const avgXPPerStudent = studentCount > 0
        ? (totalXPAwarded / studentCount).toFixed(2)
        : 0;

      batchData.push({
        batch,
        studentCount,
        totalClasses: entries.length,
        totalAttendances,
        attendancePercent: parseFloat(attendancePercent),
        totalLateJoins,
        lateJoinPercent: parseFloat(lateJoinPercent),
        totalXPAwarded,
        avgXPPerStudent: parseFloat(avgXPPerStudent)
      });
    }

    // Sort by attendance percentage
    batchData.sort((a, b) => b.attendancePercent - a.attendancePercent);

    res.json({ batchData });
  } catch (error) {
    logger.error('Get batch comparison error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== STUDENT ENGAGEMENT METRICS =====================
exports.getStudentEngagement = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { startDate, endDate } = req.query;

    // Get student
    const student = await User.findById(studentId);
    if (!student || student.role !== 'student') {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Build date filter
    const dateFilter = {};
    if (startDate && endDate) {
      dateFilter.createdAt = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    }

    // Attendance metrics
    const attendanceFilter = { studentId };
    if (startDate && endDate) {
      const entries = await TimetableEntry.find({
        date: {
          $gte: new Date(startDate),
          $lte: new Date(endDate)
        },
        batch: student.batch,
        isDeleted: false
      }).select('entryId');
      
      attendanceFilter.entryId = { $in: entries.map(e => e.entryId) };
    }

    const totalAttendances = await Attendance.countDocuments(attendanceFilter);
    const lateJoins = await Attendance.countDocuments({
      ...attendanceFilter,
      lateJoinMinutes: { $gt: 5 }
    });
    const firstToJoinCount = await Attendance.countDocuments({
      ...attendanceFilter,
      isFirstToJoin: true
    });

    // Query metrics
    const queriesAsked = await Query.countDocuments({
      askedBy: studentId,
      ...dateFilter
    });

    // Answer metrics
    const answersGiven = await Answer.countDocuments({
      answeredBy: studentId,
      ...dateFilter
    });

    // Feedback metrics
    const feedbackGiven = await Feedback.countDocuments({
      studentId,
      ...dateFilter
    });

    // Average rating given
    const avgRatings = await Feedback.aggregate([
      {
        $match: { studentId: student._id, ...dateFilter }
      },
      {
        $group: {
          _id: null,
          avgRating: { $avg: '$rating' }
        }
      }
    ]);

    const avgRatingGiven = avgRatings.length > 0 ? avgRatings[0].avgRating.toFixed(2) : 0;

    res.json({
      studentId,
      studentName: student.fullName,
      batch: student.batch,
      xp: student.xp,
      currentStreak: student.currentStreak || 0,
      longestStreak: student.longestStreak || 0,
      attendance: {
        total: totalAttendances,
        lateJoins,
        lateJoinPercent: totalAttendances > 0 ? ((lateJoins / totalAttendances) * 100).toFixed(2) : 0,
        firstToJoinCount
      },
      engagement: {
        queriesAsked,
        answersGiven,
        feedbackGiven,
        avgRatingGiven: parseFloat(avgRatingGiven)
      }
    });
  } catch (error) {
    logger.error('Get student engagement error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== FEEDBACK ANALYTICS =====================
exports.getFeedbackAnalytics = async (req, res) => {
  try {
    const { teacherId, startDate, endDate, batch, courseId } = req.query;

    // Build timetable filter
    const ttFilter = {
      isDeleted: false,
      isCompleted: true
    };

    if (teacherId) ttFilter.teacherId = teacherId;
    if (batch) ttFilter.batch = batch;
    if (courseId) ttFilter.courseId = courseId;
    if (startDate && endDate) {
      ttFilter.date = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    }

    // Get matching entries
    const entries = await TimetableEntry.find(ttFilter).select('entryId topic date');
    const entryIds = entries.map(e => e.entryId);

    // Get all feedback
    const feedbacks = await Feedback.find({ entryId: { $in: entryIds } })
      .populate('studentId', 'fullName batch')
      .sort({ createdAt: -1 });

    // Calculate rating distribution
    const ratingDistribution = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0
    };

    let totalRating = 0;
    let feedbackCount = feedbacks.length;

    feedbacks.forEach(fb => {
      ratingDistribution[fb.rating]++;
      totalRating += fb.rating;
    });

    const avgRating = feedbackCount > 0 ? (totalRating / feedbackCount).toFixed(2) : 0;

    // Get feedback trends over time (by day)
    const dailyFeedback = {};

    for (const fb of feedbacks) {
      const entry = entries.find(e => e.entryId === fb.entryId);
      if (entry) {
        const dateKey = entry.date.toISOString().split('T')[0];
        if (!dailyFeedback[dateKey]) {
          dailyFeedback[dateKey] = {
            date: dateKey,
            count: 0,
            totalRating: 0,
            ratings: []
          };
        }
        dailyFeedback[dateKey].count++;
        dailyFeedback[dateKey].totalRating += fb.rating;
        dailyFeedback[dateKey].ratings.push(fb.rating);
      }
    }

    const trendData = Object.values(dailyFeedback).map(day => ({
      date: day.date,
      count: day.count,
      avgRating: (day.totalRating / day.count).toFixed(2)
    })).sort((a, b) => new Date(a.date) - new Date(b.date));

    res.json({
      summary: {
        totalFeedback: feedbackCount,
        avgRating: parseFloat(avgRating),
        ratingDistribution
      },
      trendData,
      recentFeedback: feedbacks.slice(0, 10).map(fb => ({
        entryId: fb.entryId,
        studentName: fb.anonymous ? 'Anonymous' : fb.studentId?.name,
        rating: fb.rating,
        comment: fb.comment,
        createdAt: fb.createdAt
      }))
    });
  } catch (error) {
    logger.error('Get feedback analytics error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CLASS PERFORMANCE METRICS =====================
exports.getClassPerformance = async (req, res) => {
  try {
    const { entryId } = req.params;

    const entry = await TimetableEntry.findOne({ entryId })
      .populate('courseId', 'courseName courseCode')
      .populate('teacherId', 'fullName email');

    if (!entry) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Get attendances
    const attendances = await Attendance.find({ entryId })
      .populate('studentId', 'fullName email batch');

    const totalStudents = await User.countDocuments({
      batch: entry.batch,
      role: 'student',
      isActive: true
    });

    // Calculate metrics
    const presentCount = attendances.length;
    const absentCount = totalStudents - presentCount;
    const attendancePercent = totalStudents > 0
      ? ((presentCount / totalStudents) * 100).toFixed(2)
      : 0;

    const lateJoins = attendances.filter(a => a.lateJoinMinutes > 5).length;
    const onTime = attendances.filter(a => a.lateJoinMinutes <= 5).length;
    const firstToJoin = attendances.filter(a => a.isFirstToJoin);

    const totalXPAwarded = attendances.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);
    const avgXPPerStudent = presentCount > 0
      ? (totalXPAwarded / presentCount).toFixed(2)
      : 0;

    // Get feedback
    const feedbacks = await Feedback.find({ entryId })
      .populate('studentId', 'fullName');
    const avgFeedbackRating = feedbackCount > 0
      ? (feedbacks.reduce((sum, fb) => sum + fb.rating, 0) / feedbackCount).toFixed(2)
      : null;

    // Get queries asked during class
    const queries = await Query.find({
      courseId: entry.courseId,
      createdAt: {
        $gte: new Date(entry.date.setHours(0, 0, 0)),
        $lte: new Date(entry.date.setHours(23, 59, 59))
      }
    }).countDocuments();

    res.json({
      class: {
        entryId: entry.entryId,
        topic: entry.topic,
        date: entry.date,
        startTime: entry.startTime,
        endTime: entry.endTime,
        type: entry.type,
        course: entry.courseId,
        teacher: entry.teacherId,
        batch: entry.batch
      },
      attendance: {
        totalStudents,
        present: presentCount,
        absent: absentCount,
        attendancePercent: parseFloat(attendancePercent),
        lateJoins,
        onTime,
        firstToJoin: firstToJoin.length > 0 ? {
          count: firstToJoin.length,
          student: firstToJoin[0].studentId?.fullName
        } : null
      },
      xp: {
        totalAwarded: totalXPAwarded,
        avgPerStudent: parseFloat(avgXPPerStudent)
      },
      feedback: {
        count: feedbackCount,
        avgRating: avgFeedbackRating ? parseFloat(avgFeedbackRating) : null,
        feedbacks: feedbacks.map(fb => ({
          studentName: fb.anonymous ? 'Anonymous' : fb.studentId?.fullName,
          rating: fb.rating,
          comment: fb.comment,
          teacherResponse: fb.teacherResponse,
          createdAt: fb.createdAt
        }))
      },
      engagement: {
        queriesAsked: queries
      },
      studentList: attendances.map(a => ({
        name: a.studentId?.fullName,
        email: a.studentId?.email,
        markedAt: a.markedAt,
        lateJoinMinutes: a.lateJoinMinutes,
        xpAwarded: a.xpAwarded,
        isFirstToJoin: a.isFirstToJoin
      }))
    });
  } catch (error) {
    logger.error('Get class performance error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== EXPORT DATA (CSV FORMAT) =====================
exports.getExportData = async (req, res) => {
  try {
    const { type, teacherId, startDate, endDate, batch, courseId } = req.query;

    if (type === 'attendance') {
      // Build filter
      const filter = {
        isDeleted: false
      };

      if (teacherId) filter.teacherId = teacherId;
      if (batch) filter.batch = batch;
      if (courseId) filter.courseId = courseId;
      if (startDate && endDate) {
        filter.date = {
          $gte: new Date(startDate),
          $lte: new Date(endDate)
        };
      }

      const entries = await TimetableEntry.find(filter)
        .populate('courseId', 'courseName courseCode')
        .populate('teacherId', 'fullName')

      const exportData = [];

      for (const entry of entries) {
        const attendances = await Attendance.find({ entryId: entry.entryId })
          .populate('studentId', 'fullName email batch');

        const studentCount = await User.countDocuments({
          batch: entry.batch,
          role: 'student',
          isActive: true
        });

        const presentCount = attendances.length;
        const attendancePercent = studentCount > 0
          ? ((presentCount / studentCount) * 100).toFixed(2)
          : 0;

        exportData.push({
          Date: entry.date.toISOString().split('T')[0],
          Topic: entry.topic,
          Course: entry.courseId?.courseName || 'N/A',
          Teacher: entry.teacherId?.fullName || 'N/A',
          Batch: entry.batch,
          'Start Time': entry.startTime,
          'End Time': entry.endTime,
          Type: entry.type,
          'Total Students': studentCount,
          Present: presentCount,
          Absent: studentCount - presentCount,
          'Attendance %': attendancePercent,
          Status: entry.isCancelled ? 'Cancelled' : entry.isCompleted ? 'Completed' : 'Scheduled'
        });
      }

      res.json({ data: exportData });
    } else if (type === 'student-detail') {
      // Detailed student-wise attendance
      const filter = {
        isDeleted: false,
        isCancelled: false
      };

      if (batch) filter.batch = batch;
      if (startDate && endDate) {
        filter.date = {
          $gte: new Date(startDate),
          $lte: new Date(endDate)
        };
      }

      const entries = await TimetableEntry.find(filter);
      const students = await User.find({
        batch: batch || { $exists: true },
        role: 'student',
        isActive: true
      }).sort({ name: 1 });

      const exportData = [];

      for (const student of students) {
        const attendances = await Attendance.find({
          studentId: student._id,
          entryId: { $in: entries.map(e => e.entryId) }
        });

        const totalClasses = entries.length;
        const attended = attendances.length;
        const lateCount = attendances.filter(a => a.lateJoinMinutes > 5).length;
        const firstToJoinCount = attendances.filter(a => a.isFirstToJoin).length;
        const totalXP = attendances.reduce((sum, a) => sum + (a.xpAwarded || 0), 0);

        exportData.push({
          Name: student.fullName,
          Email: student.email,
          Batch: student.batch,
          'Total Classes': totalClasses,
          Attended: attended,
          Absent: totalClasses - attended,
          'Attendance %': totalClasses > 0 ? ((attended / totalClasses) * 100).toFixed(2) : 0,
          'Late Joins': lateCount,
          'First to Join': firstToJoinCount,
          'Total XP from Attendance': totalXP,
          'Current Streak': student.currentStreak || 0,
          'Longest Streak': student.longestStreak || 0
        });
      }

      res.json({ data: exportData });
    } else if (type === 'timetable') {
      // Full schedule export for the requesting teacher (or all for admin)
      const filter = { isDeleted: false };
      if (req.user.role !== 'admin') filter.teacherId = req.user.id;
      if (batch) filter.batch = batch;
      if (startDate && endDate) {
        filter.date = { $gte: new Date(startDate), $lte: new Date(endDate) };
      }

      const entries = await TimetableEntry.find(filter)
        .populate('courseId', 'courseName courseCode title')
        .sort({ date: 1, startTime: 1 });

      const exportData = entries.map(e => ({
        'Entry ID': e.entryId,
        Date: e.date ? e.date.toISOString().split('T')[0] : '',
        'Start Time': e.startTime,
        'End Time': e.endTime,
        'Duration (mins)': e.durationMins,
        Topic: e.topic,
        Course: e.courseId?.courseName || e.courseId?.title || 'N/A',
        'Course Code': e.courseId?.courseCode || 'N/A',
        Batch: e.batch,
        Type: e.type,
        Venue: e.offline?.venue || 'N/A',
        'Jitsi Room': e.online?.jitsiRoom || 'N/A',
        'Meet URL': e.online?.meetUrl || 'N/A',
        Status: e.isCancelled ? 'Cancelled' : e.isCompleted ? 'Completed' : 'Scheduled',
        'XP Value': e.xpValue || 0,
        Recurring: e.recurringSeriesId ? 'Yes' : 'No'
      }));

      res.json({ data: exportData });
    } else {
      res.status(400).json({ message: 'Invalid export type. Use "attendance", "student-detail", or "timetable"' });
    }
  } catch (error) {
    logger.error('Export data error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
