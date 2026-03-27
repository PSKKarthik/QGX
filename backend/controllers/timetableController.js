const TimetableEntry = require('../models/TimetableEntry');
const logger = require('../config/logger');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const Course = require('../models/Course');
const { createNotification } = require('./notificationController');
const {
  generateJitsiUrl,
  generateAttendanceCode,
  calculateDuration,
  generateEntryId,
  parseTimeOnDate
} = require('../utils/timetableUtils');

// ===================== CREATE TIMETABLE ENTRY =====================
exports.createEntry = async (req, res) => {
  try {
    const {
      topic,
      courseId,
      date,
      startTime,
      endTime,
      type,
      batch,
      venue,
      customLink,
      xpValue,
      repeat,
      repeatDays,
      visibleTo
    } = req.body;

    const teacher = await User.findById(req.user.id);
    if (!teacher || teacher.role !== 'teacher') {
      return res.status(403).json({ message: 'Only teachers can create timetable entries' });
    }

    const durationMins = calculateDuration(startTime, endTime);
    const entryId = generateEntryId();

    const entryData = {
      entryId,
      topic,
      courseId: courseId || null,
      teacherId: teacher._id,
      teacherName: teacher.fullName,
      date: new Date(date),
      startTime,
      endTime,
      durationMins,
      type,
      batch,
      xpValue: xpValue || 10,
      repeat: repeat || 'none',
      repeatDays: repeatDays || [],
      visibleTo: visibleTo || []
    };

    // Handle online class
    if (type === 'online') {
      let courseCode = 'CLASS';
      if (courseId) {
        const course = await Course.findById(courseId);
        if (course) courseCode = course.courseCode;
      }

      const { jitsiRoom, meetUrl } = generateJitsiUrl(courseCode, new Date(date), teacher.qgxId);
      entryData.online = {
        platform: 'Jitsi Meet',
        jitsiRoom,
        meetUrl: customLink || meetUrl,
        customLink
      };
    }

    // Handle offline class
    if (type === 'offline') {
      const code = generateAttendanceCode();
      const classDate = new Date(date);
      const codeValidFrom = parseTimeOnDate(classDate, startTime);
      const codeValidTill = new Date(parseTimeOnDate(classDate, endTime).getTime() + 30 * 60 * 1000);

      entryData.offline = {
        venue: venue || 'Campus',
        attendanceCode: code,
        codeValidFrom,
        codeValidTill
      };
    }

    // Handle recurring classes
    if (repeat !== 'none' && repeatDays && repeatDays.length > 0) {
      const seriesId = `SERIES-${Date.now()}-${Math.random().toString(36).substring(7)}`;
      entryData.recurringSeriesId = seriesId;
    }

    const entry = await TimetableEntry.create(entryData);

    res.status(201).json({
      message: 'Timetable entry created successfully',
      entry
    });
  } catch (error) {
    logger.error('Create entry error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CREATE RECURRING CLASSES =====================
exports.createRecurringClasses = async (req, res) => {
  try {
    const {
      topic,
      courseId,
      startDate,
      endDate,
      startTime,
      endTime,
      type,
      batch,
      venue,
      customLink,
      xpValue,
      repeat,
      repeatDays // ['Monday', 'Wednesday', 'Friday']
    } = req.body;

    const teacher = await User.findById(req.user.id);
    if (!teacher || teacher.role !== 'teacher') {
      return res.status(403).json({ message: 'Only teachers can create timetable entries' });
    }

    if (!repeat || repeat === 'none') {
      return res.status(400).json({ message: 'Repeat pattern is required for recurring classes' });
    }

    if (repeat === 'weekly' && (!repeatDays || repeatDays.length === 0)) {
      return res.status(400).json({ message: 'Please select at least one day for weekly recurring classes' });
    }

    // Generate series ID
    const seriesId = `SERIES-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const durationMins = calculateDuration(startTime, endTime);
    
    const start = new Date(startDate);
    const end = new Date(endDate);
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    // Generate entries based on pattern
    let currentDate = new Date(start);
    let counter = 0;
    const maxEntries = 100; // Safety limit
    const entriesToInsert = []; // Accumulate all docs, then insertMany in one round-trip

    while (currentDate <= end && counter < maxEntries) {
      let shouldCreate = false;

      if (repeat === 'daily') {
        shouldCreate = true;
      } else if (repeat === 'weekly') {
        const dayName = dayNames[currentDate.getDay()];
        shouldCreate = repeatDays.includes(dayName);
      }

      if (shouldCreate) {
        const entryId = generateEntryId();
        const entryData = {
          entryId,
          topic,
          courseId: courseId || null,
          teacherId: teacher._id,
          teacherName: teacher.fullName,
          date: new Date(currentDate),
          startTime,
          endTime,
          durationMins,
          type,
          batch,
          xpValue: xpValue || 10,
          repeat,
          repeatDays: repeatDays || [],
          recurringSeriesId: seriesId
        };

        // Handle online class
        if (type === 'online') {
          let courseCode = 'CLASS';
          if (courseId) {
            const course = await Course.findById(courseId);
            if (course) courseCode = course.courseCode;
          }

          const { jitsiRoom, meetUrl } = generateJitsiUrl(courseCode, currentDate, teacher.qgxId);
          entryData.online = {
            platform: 'Jitsi Meet',
            jitsiRoom,
            meetUrl: customLink || meetUrl,
            customLink
          };
        }

        // Handle offline class
        if (type === 'offline') {
          const code = generateAttendanceCode();
          const classDate = new Date(currentDate);
          const codeValidFrom = parseTimeOnDate(classDate, startTime);
          const codeValidTill = new Date(parseTimeOnDate(classDate, endTime).getTime() + 30 * 60 * 1000);

          entryData.offline = {
            venue: venue || 'Campus',
            attendanceCode: code,
            codeValidFrom,
            codeValidTill
          };
        }

        entriesToInsert.push(entryData);
      }

      // Move to next day
      currentDate.setDate(currentDate.getDate() + 1);
      counter++;
    }

    // Single bulk insert instead of one DB round-trip per entry
    const createdEntries = entriesToInsert.length > 0
      ? await TimetableEntry.insertMany(entriesToInsert, { ordered: false })
      : [];

    res.status(201).json({
      message: `Successfully created ${createdEntries.length} recurring classes`,
      seriesId,
      count: createdEntries.length,
      entries: createdEntries
    });
  } catch (error) {
    logger.error('Create recurring classes error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CANCEL ENTIRE RECURRING SERIES =====================
exports.cancelRecurringSeries = async (req, res) => {
  try {
    const { seriesId } = req.params;
    const { reason } = req.body;

    const entries = await TimetableEntry.find({ recurringSeriesId: seriesId });
    
    if (entries.length === 0) {
      return res.status(404).json({ message: 'Recurring series not found' });
    }

    // Check authorization
    if (entries[0].teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Cancel all non-completed entries in the series
    const result = await TimetableEntry.updateMany(
      {
        recurringSeriesId: seriesId,
        isCompleted: false,
        isCancelled: false
      },
      {
        $set: {
          isCancelled: true,
          cancelReason: reason || 'Recurring series cancelled',
          cancelledAt: new Date()
        }
      }
    );

    res.json({
      message: `Cancelled ${result.modifiedCount} classes from recurring series`,
      cancelledCount: result.modifiedCount
    });
  } catch (error) {
    logger.error('Cancel series error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== DELETE ENTIRE RECURRING SERIES =====================
exports.deleteRecurringSeries = async (req, res) => {
  try {
    const { seriesId } = req.params;

    const entries = await TimetableEntry.find({ recurringSeriesId: seriesId });
    
    if (entries.length === 0) {
      return res.status(404).json({ message: 'Recurring series not found' });
    }

    // Check authorization
    if (entries[0].teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Delete all entries in the series that haven't been completed
    const result = await TimetableEntry.updateMany(
      {
        recurringSeriesId: seriesId,
        isCompleted: false
      },
      {
        $set: { isDeleted: true }
      }
    );

    res.json({
      message: `Deleted ${result.modifiedCount} classes from recurring series`,
      deletedCount: result.modifiedCount
    });
  } catch (error) {
    logger.error('Delete series error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ENTRIES FOR STUDENT =====================
exports.getStudentEntries = async (req, res) => {
  try {
    const studentId = req.params.id || req.user.id;
    const student = await User.findById(studentId);

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Check if student has a batch assigned
    if (!student.batch) {
      return res.status(400).json({ 
        message: 'Your account does not have a batch assigned. Please contact your administrator.',
        error: 'NO_BATCH_ASSIGNED'
      });
    }

    // Build query with visibility logic
    // Student can see classes if:
    // 1. Batch matches
    // 2. Not cancelled or deleted
    // 3. Either visibleTo is empty (all students) OR student ID is in visibleTo
    const query = {
      batch: student.batch,
      isDeleted: false,
      $or: [
        { visibleTo: { $size: 0 } }, // Empty array - visible to all in batch
        { visibleTo: student._id } // Student ID is in the visibleTo array
      ]
    };

    // Add date filtering if provided
    if (req.query.date) {
      const targetDate = new Date(req.query.date);
      const nextDate = new Date(targetDate);
      nextDate.setDate(nextDate.getDate() + 1);
      
      query.date = {
        $gte: targetDate,
        $lt: nextDate
      };
    }

    const entries = await TimetableEntry.find(query)
      .populate('courseId', 'title courseCode')
      .sort({ date: 1, startTime: 1 });

    // Get attendance records for this student
    const attendanceRecords = await Attendance.find({ studentId: student._id });
    const attendanceMap = {};
    attendanceRecords.forEach(att => {
      attendanceMap[att.entryId] = att;
    });

    // Enrich entries with attendance status
    const enrichedEntries = entries.map(entry => {
      const entryObj = entry.toObject();
      entryObj.attendance = attendanceMap[entry.entryId] || null;
      return entryObj;
    });

    res.json({ entries: enrichedEntries });
  } catch (error) {
    logger.error('Get student entries error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ENTRIES FOR TEACHER =====================
exports.getTeacherEntries = async (req, res) => {
  try {
    const teacherId = req.params.id || req.user.id;

    const entries = await TimetableEntry.find({
      teacherId,
      isDeleted: false
    })
      .populate('courseId', 'title courseCode')
      .sort({ date: -1, startTime: 1 });

    // Get attendance count for each entry
    const enrichedEntries = await Promise.all(
      entries.map(async entry => {
        const attendanceCount = await Attendance.countDocuments({ entryId: entry.entryId });
        const entryObj = entry.toObject();
        entryObj.attendanceCount = attendanceCount;
        return entryObj;
      })
    );

    res.json({ entries: enrichedEntries });
  } catch (error) {
    logger.error('Get teacher entries error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ALL ENTRIES (ADMIN) =====================
exports.getAllEntries = async (req, res) => {
  try {
    const { date, batch, teacherId } = req.query;
    const filter = { isDeleted: false };

    if (date) filter.date = new Date(date);
    if (batch) filter.batch = batch;
    if (teacherId) filter.teacherId = teacherId;

    const entries = await TimetableEntry.find(filter)
      .populate('teacherId', 'fullName qgxId')
      .populate('courseId', 'title courseCode')
      .sort({ date: -1, startTime: 1 });

    res.json({ entries });
  } catch (error) {
    logger.error('Get all entries error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ENTRIES IN DATE RANGE =====================
exports.getEntriesInRange = async (req, res) => {
  try {
    const { start, end } = req.query;
    
    if (!start || !end) {
      return res.status(400).json({ message: 'Start and end dates are required' });
    }

    const startDate = new Date(start);
    const endDate = new Date(end);
    
    // Get user's batch for filtering
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Build query based on role
    const query = {
      date: { $gte: startDate, $lte: endDate },
      isDeleted: false,
      isCancelled: false // Don't show cancelled classes by default
    };

    if (user.role === 'student') {
      // Check if student has a batch assigned
      if (!user.batch) {
        return res.status(400).json({ 
          message: 'Your account does not have a batch assigned. Please contact your administrator.',
          error: 'NO_BATCH_ASSIGNED'
        });
      }
      
      // Student can see classes where:
      // 1. Batch matches AND
      // 2. Either visibleTo is empty (visible to all) OR student ID is in visibleTo array
      query.batch = user.batch;
      query.$or = [
        { visibleTo: { $size: 0 } }, // Empty array - visible to all in batch
        { visibleTo: user._id } // Student ID is in the visibleTo array
      ];
    } else if (user.role === 'teacher') {
      query.teacherId = user._id;
    }
    // Admin can see all entries (no additional filter)

    const entries = await TimetableEntry.find(query)
      .populate('courseId', 'title courseCode')
      .populate('teacherId', 'fullName')
      .sort({ date: 1, startTime: 1 });

    // If student, enrich with attendance data
    if (user.role === 'student') {
      const attendanceRecords = await Attendance.find({ 
        studentId: user._id,
        entryId: { $in: entries.map(e => e.entryId) }
      });
      
      const attendanceMap = {};
      attendanceRecords.forEach(att => {
        attendanceMap[att.entryId] = att;
      });

      const enrichedEntries = entries.map(entry => {
        const entryObj = entry.toObject();
        entryObj.attendance = attendanceMap[entry.entryId] || null;
        return entryObj;
      });

      return res.json({ entries: enrichedEntries });
    }

    // For teacher/admin
    res.json({ entries });
  } catch (error) {
    logger.error('Get entries in range error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== UPDATE ENTRY =====================
exports.updateEntry = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    // Only the teacher who created it can update
    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Recalculate duration if times changed
    if (updates.startTime || updates.endTime) {
      const start = updates.startTime || entry.startTime;
      const end = updates.endTime || entry.endTime;
      updates.durationMins = calculateDuration(start, end);
    }

    Object.assign(entry, updates);
    await entry.save();

    res.json({ message: 'Entry updated successfully', entry });
  } catch (error) {
    logger.error('Update entry error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CANCEL CLASS =====================
exports.cancelClass = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    entry.isCancelled = true;
    entry.cancelReason = reason || 'No reason provided';
    entry.cancelledAt = new Date();
    await entry.save();

    // Notify all students in the batch
    const students = await User.find({ batch: entry.batch, role: 'student', isApproved: true }).select('_id').lean();
    for (const student of students) {
      createNotification({
        type: 'class_cancelled',
        priority: 'high',
        recipient: student._id,
        title: 'Class Cancelled',
        message: `"${entry.topic}" on ${new Date(entry.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} at ${entry.startTime} has been cancelled. ${entry.cancelReason}`,
        metadata: { link: '/dashboard/student.html#timetable', entryId: entry._id },
      }).catch(err => logger.error('Notification error (cancel):', err));
    }

    res.json({ message: 'Class cancelled successfully', entry });
  } catch (error) {
    logger.error('Cancel class error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== RESCHEDULE CLASS =====================
exports.rescheduleClass = async (req, res) => {
  try {
    const { id } = req.params;
    const { newDate, newStartTime, newEndTime } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    entry.rescheduledFrom = {
      originalDate: entry.date,
      originalStartTime: entry.startTime,
      originalEndTime: entry.endTime
    };

    entry.date = new Date(newDate);
    entry.startTime = newStartTime;
    entry.endTime = newEndTime;
    entry.durationMins = calculateDuration(newStartTime, newEndTime);
    entry.isRescheduled = true;

    await entry.save();

    // Notify all students in the batch
    const students = await User.find({ batch: entry.batch, role: 'student', isApproved: true }).select('_id').lean();
    const newDateStr = new Date(newDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    for (const student of students) {
      createNotification({
        type: 'class_rescheduled',
        priority: 'high',
        recipient: student._id,
        title: 'Class Rescheduled',
        message: `"${entry.topic}" has been rescheduled to ${newDateStr} at ${newStartTime}`,
        metadata: { link: '/dashboard/student.html#timetable', entryId: entry._id },
      }).catch(err => logger.error('Notification error (reschedule):', err));
    }

    res.json({ message: 'Class rescheduled successfully', entry });
  } catch (error) {
    logger.error('Reschedule class error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== MARK CLASS AS COMPLETED =====================
exports.markComplete = async (req, res) => {
  try {
    const { id } = req.params;
    const { topicsCovered, homeworkNote, nextClassNote, classNotes, recordingLink } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Only the class teacher can mark it complete' });
    }

    entry.isCompleted = true;
    entry.completedAt = new Date();
    entry.topicsCovered = topicsCovered;
    entry.homeworkNote = homeworkNote;
    entry.nextClassNote = nextClassNote;
    entry.classNotesContent = classNotes;
    entry.recordingLink = recordingLink;
    await entry.save();

    // Award XP to all attending students
    const attendances = await Attendance.find({ entryId: id, xpStatus: 'pending' });

    for (const attendance of attendances) {
      let xpToAward = entry.xpValue;

      // Apply late join penalty if applicable
      if (attendance.isLate && attendance.lateJoinMinutes > 5) {
        const penaltyPercent = Math.min(50, attendance.lateJoinMinutes * 2); // 2% per minute, max 50%
        xpToAward = Math.floor(xpToAward * (100 - penaltyPercent) / 100);
      }

      // Apply first-to-join bonus (+20 XP)
      if (attendance.isFirstToJoin) {
        xpToAward += 20;
      }

      // Attendance streak bonus: every 5th class attended → +50 XP
      const attendedCount = await Attendance.countDocuments({ studentId: attendance.studentId });
      if ((attendedCount + 1) % 5 === 0) {
        xpToAward += 50;
      }

      // Award XP to student
      const student = await User.findById(attendance.studentId);
      if (student) {
        student.xp = (student.xp || 0) + xpToAward;
        await student.save();
      }

      // Update attendance record
      attendance.xpStatus = 'awarded';
      attendance.xpAwarded = xpToAward;
      attendance.xpCollected = true;
      await attendance.save();
    }

    // Award +25 XP to the teacher for conducting the class
    await User.findByIdAndUpdate(entry.teacherId, { $inc: { xp: 25 } });

    entry.xpAwarded = true;
    entry.xpAwardedAt = new Date();
    await entry.save();

    res.json({
      message: 'Class marked as completed and XP awarded',
      entry,
      xpAwardedTo: attendances.length
    });
  } catch (error) {
    logger.error('Mark complete error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CANCEL CLASS =====================
exports.cancelClass = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id }).populate('teacherId courseId');
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId._id.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (entry.isCompleted) {
      return res.status(400).json({ message: 'Cannot cancel a completed class' });
    }

    if (entry.isCancelled) {
      return res.status(400).json({ message: 'Class is already cancelled' });
    }

    entry.isCancelled = true;
    entry.cancelReason = reason || 'No reason provided';
    entry.cancelledAt = new Date();
    await entry.save();

    // Send notifications to all batch students
    try {
      const students = await User.find({
        role: 'student',
        batch: entry.batch,
        institution: entry.institution,
        isApproved: true,
        isDeleted: false
      }).select('_id');

      const notificationPromises = students.map(student =>
        createNotification({
          type: 'class_cancelled',
          priority: 'high',
          recipient: student._id,
          sender: req.user.id,
          title: 'Class Cancelled',
          message: `The class "${entry.topic}" for ${entry.courseId.courseName} scheduled on ${entry.date.toLocaleDateString()} at ${entry.startTime} has been cancelled.`,
          metadata: {
            entryId: entry._id,
            link: `/pages/dashboard/student.html?section=timetable`
          }
        })
      );

      await Promise.all(notificationPromises);
      console.log(`✓ Sent ${students.length} cancellation notifications`);
    } catch (notifError) {
      logger.error('Error sending notifications:', notifError);
      // Don't fail the request if notifications fail
    }

    res.json({
      message: 'Class cancelled successfully',
      entry
    });
  } catch (error) {
    logger.error('Cancel class error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== RESCHEDULE CLASS =====================
exports.rescheduleClass = async (req, res) => {
  try {
    const { id } = req.params;
    const { newDate, newStartTime, newEndTime, reason } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id }).populate('teacherId courseId');
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId._id.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (entry.isCompleted) {
      return res.status(400).json({ message: 'Cannot reschedule a completed class' });
    }

    if (entry.isCancelled) {
      return res.status(400).json({ message: 'Cannot reschedule a cancelled class. Create a new class instead.' });
    }

    // Store old values for notification
    const oldDate = entry.date;
    const oldStartTime = entry.startTime;
    const oldEndTime = entry.endTime;

    // Update with new values
    entry.date = new Date(newDate);
    entry.startTime = newStartTime;
    entry.endTime = newEndTime;
    entry.durationMins = calculateDuration(newStartTime, newEndTime);
    entry.isRescheduled = true;
    entry.rescheduledFrom = {
      date: oldDate,
      startTime: oldStartTime,
      endTime: oldEndTime,
      reason: reason || 'No reason provided',
      rescheduledAt: new Date()
    };

    await entry.save();

    // Send notifications to all batch students
    try {
      const students = await User.find({
        role: 'student',
        batch: entry.batch,
        institution: entry.institution,
        isApproved: true,
        isDeleted: false
      }).select('_id');

      const notificationPromises = students.map(student =>
        createNotification({
          type: 'class_rescheduled',
          priority: 'high',
          recipient: student._id,
          sender: req.user.id,
          title: 'Class Rescheduled',
          message: `The class "${entry.topic}" for ${entry.courseId.courseName} has been rescheduled from ${oldDate.toLocaleDateString()} ${oldStartTime} to ${entry.date.toLocaleDateString()} ${newStartTime}.`,
          metadata: {
            entryId: entry._id,
            link: `/pages/dashboard/student.html?section=timetable`
          }
        })
      );

      await Promise.all(notificationPromises);
      console.log(`✓ Sent ${students.length} reschedule notifications`);
    } catch (notifError) {
      logger.error('Error sending notifications:', notifError);
      // Don't fail the request if notifications fail
    }

    res.json({
      message: 'Class rescheduled successfully',
      entry
    });
  } catch (error) {
    logger.error('Reschedule class error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GENERATE NEW ATTENDANCE CODE =====================
exports.regenerateCode = async (req, res) => {
  try {
    const { id } = req.params;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.type !== 'offline') {
      return res.status(400).json({ message: 'Can only generate codes for offline classes' });
    }

    const newCode = generateAttendanceCode();
    entry.offline.attendanceCode = newCode;
    await entry.save();

    res.json({ message: 'New code generated', code: newCode });
  } catch (error) {
    logger.error('Regenerate code error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== UPLOAD CLASS NOTES =====================
exports.uploadClassNotes = async (req, res) => {
  try {
    const { id } = req.params;
    const { notesContent, notesUrl } = req.body;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (!entry.isCompleted) {
      return res.status(400).json({ message: 'Cannot upload notes for a class that is not completed yet' });
    }

    entry.classNotesContent = notesContent || '';
    entry.classNotesUrl = notesUrl || '';
    entry.notesUploadedAt = new Date();
    await entry.save();

    // Notify all batch students that notes are available
    try {
      const students = await User.find({
        role: 'student',
        batch: entry.batch,
        institution: entry.institution,
        isApproved: true,
        isDeleted: false,
      }).select('_id');
      await Promise.all(students.map(s =>
        createNotification({
          type: 'notes_uploaded',
          priority: 'medium',
          recipient: s._id,
          sender: req.user.id,
          title: 'Class Notes Available',
          message: `Notes for "${entry.topic}" have been uploaded.`,
          metadata: { entryId: entry._id, link: '/pages/dashboard/student.html?section=timetable' },
        })
      ));
    } catch (notifError) {
      logger.error('Error sending notes notifications:', notifError);
    }

    res.json({
      message: 'Class notes uploaded successfully',
      entry
    });
  } catch (error) {
    logger.error('Upload notes error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== ADD RECORDING LINK =====================
exports.addRecordingLink = async (req, res) => {
  try {
    const { id } = req.params;
    const { recordingLink } = req.body;

    if (!recordingLink || !recordingLink.trim()) {
      return res.status(400).json({ message: 'Recording link is required' });
    }

    const entry = await TimetableEntry.findOne({ entryId: id }).populate('courseId');
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    if (!entry.isCompleted) {
      return res.status(400).json({ message: 'Cannot add recording for a class that is not completed yet' });
    }

    entry.recordingLink = recordingLink.trim();
    entry.recordingUploadedAt = new Date();
    await entry.save();

    // Send notifications to all batch students
    try {
      const students = await User.find({
        role: 'student',
        batch: entry.batch,
        institution: entry.institution,
        isApproved: true,
        isDeleted: false
      }).select('_id');

      const notificationPromises = students.map(student =>
        createNotification({
          type: 'recording_added',
          priority: 'medium',
          recipient: student._id,
          sender: req.user.id,
          title: 'Class Recording Available',
          message: `The recording for "${entry.topic}" (${entry.courseId.courseName}) is now available.`,
          metadata: {
            entryId: entry._id,
            link: `/pages/dashboard/student.html?section=timetable`
          }
        })
      );

      await Promise.all(notificationPromises);
      console.log(`✓ Sent ${students.length} recording notifications`);
    } catch (notifError) {
      logger.error('Error sending notifications:', notifError);
      // Don't fail the request if notifications fail
    }

    res.json({
      message: 'Recording link added successfully',
      entry
    });
  } catch (error) {
    logger.error('Add recording error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET JITSI URL =====================
exports.getJitsiUrl = async (req, res) => {
  try {
    const { id } = req.params;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.type !== 'online') {
      return res.status(400).json({ message: 'This is not an online class' });
    }

    res.json({
      meetUrl: entry.online.meetUrl,
      jitsiRoom: entry.online.jitsiRoom
    });
  } catch (error) {
    logger.error('Get Jitsi URL error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== DELETE ENTRY =====================
exports.deleteEntry = async (req, res) => {
  try {
    const { id } = req.params;

    const entry = await TimetableEntry.findOne({ entryId: id });
    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    entry.isDeleted = true;
    await entry.save();

    res.json({ message: 'Entry deleted successfully' });
  } catch (error) {
    logger.error('Delete entry error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET SINGLE ENTRY =====================
exports.getEntry = async (req, res) => {
  try {
    const { id } = req.params;

    const entry = await TimetableEntry.findOne({ entryId: id, isDeleted: false })
      .populate('teacherId', 'fullName qgxId email')
      .populate('courseId', 'title courseCode');

    if (!entry) {
      return res.status(404).json({ message: 'Entry not found' });
    }

    // Check visibility permissions for students
    const user = await User.findById(req.user.id);
    if (user.role === 'student') {
      // Student can only see if batch matches AND (visibleTo is empty OR student is in visibleTo)
      const isVisibleToStudent = entry.visibleTo.length === 0 || 
        entry.visibleTo.some(id => id.toString() === user._id.toString());
      
      if (entry.batch !== user.batch || !isVisibleToStudent) {
        return res.status(403).json({ message: 'You do not have permission to view this class' });
      }
    }

    // Get attendance count
    const attendanceCount = await Attendance.countDocuments({ entryId: id });
    const entryObj = entry.toObject();
    entryObj.attendanceCount = attendanceCount;

    res.json({ entry: entryObj });
  } catch (error) {
    logger.error('Get entry error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
