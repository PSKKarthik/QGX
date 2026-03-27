const cron = require('node-cron');
const logger = require('../config/logger');
const TimetableEntry = require('../models/TimetableEntry');
const User = require('../models/User');
const Test = require('../models/Test');
const Assignment = require('../models/Assignment');
const Notification = require('../models/Notification');
const Enrollment = require('../models/Enrollment');
const socketModule = require('../socket');

/**
 * Class Reminder Cron Job
 * Runs every minute to check for classes starting in 15 minutes
 * Sends notification to all students in the batch
 */
function startClassReminderCron() {
  // Run every minute
  cron.schedule('* * * * *', async () => {
    try {
      const now = new Date();
      const in15Mins = new Date(now.getTime() + 15 * 60 * 1000);

      // Find classes starting in approximately 15 minutes (within 1-minute window)
      const startOfWindow = new Date(in15Mins.getTime() - 30 * 1000); // 14:30 mins
      const endOfWindow = new Date(in15Mins.getTime() + 30 * 1000); // 15:30 mins

      const today = new Date(now);
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      // Get entries for today
      const entries = await TimetableEntry.find({
        date: { $gte: today, $lt: tomorrow },
        isDeleted: false,
        isCancelled: false
      });

      for (const entry of entries) {
        // Parse class start time
        const [hour, min] = entry.startTime.split(':').map(Number);
        const classStart = new Date(entry.date);
        classStart.setHours(hour, min, 0, 0);

        // Check if class starts in 15 minutes
        if (classStart >= startOfWindow && classStart <= endOfWindow) {
          logger.info(`📅 Class reminder: ${entry.topic} at ${entry.startTime}`);

          // Get all students in batch
          const students = await User.find({
            batch: entry.batch,
            role: 'student',
            status: 'active',
            isApproved: true,
          });

          const io = socketModule.getIO();
          for (const student of students) {
            const notif = await Notification.create({
              type: 'class_reminder',
              priority: 'high',
              recipient: student._id,
              title: 'Class Starting Soon',
              message: `"${entry.topic}" starts in 15 minutes at ${entry.startTime}`,
              metadata: { link: '/dashboard/student.html#timetable' }
            });
            if (io) socketModule.emitToUser(String(student._id), 'notification', notif);
          }
          logger.info(`   ✓ Sent class reminder to ${students.length} students`);
        }
      }
    } catch (error) {
      logger.error('Class reminder cron error:', error);
    }
  });

  logger.info('✓ Class reminder cron started (every minute)');
}

/**
 * Auto-archive courses cron job
 * Runs every midnight to archive courses where endDate < today
 */
function startAutoArchiveCron() {
  // Run every day at midnight (00:00)
  cron.schedule('0 0 * * *', async () => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const course = await require('../models/Course');
      const result = await course.updateMany(
        {
          endDate: { $lt: today },
          status: 'published'
        },
        {
          $set: { status: 'archived' }
        }
      );

      if (result.modifiedCount > 0) {
        logger.info(`📚 Auto-archived ${result.modifiedCount} courses`);
      }
    } catch (error) {
      logger.error('Auto-archive cron error:', error);
    }
  });

  logger.info('✓ Auto-archive cron started (daily at midnight)');
}

/**
 * Test Scheduler Cron Job
 * Runs every minute to auto-activate/deactivate tests based on availableFrom/availableTill
 */
async function notifyEnrolledStudents(courseId, type, title, message, metadata) {
  try {
    const enrollments = await Enrollment.find({ course: courseId }).select('student');
    const io = socketModule.getIO();
    for (const enr of enrollments) {
      const notif = await Notification.create({
        type,
        priority: 'medium',
        recipient: enr.student,
        title,
        message,
        metadata
      });
      if (io) socketModule.emitToUser(String(enr.student), 'notification', notif);
    }
  } catch (err) {
    logger.error('notifyEnrolledStudents error:', err);
  }
}

function startTestSchedulerCron() {
  cron.schedule('* * * * *', async () => {
    try {
      const now = new Date();

      // Activate tests whose availableFrom has arrived and are still draft
      const toActivate = await Test.find({
        availableFrom: { $lte: now },
        status: 'draft',
        isDeleted: { $ne: true }
      }).select('_id testName courseId');

      for (const t of toActivate) {
        await Test.findByIdAndUpdate(t._id, { status: 'active' });
        if (t.courseId) {
          await notifyEnrolledStudents(
            t.courseId,
            'test_opened',
            'Test Now Available',
            `"${t.testName}" is now open. Good luck!`,
            { link: '/dashboard/student.html#tests' }
          );
        }
        logger.info(`✓ Test activated: ${t.testName}`);
      }

      // Close tests whose availableTill has passed and are still active
      const toClose = await Test.find({
        availableTill: { $lte: now },
        status: 'active',
        isDeleted: { $ne: true }
      }).select('_id testName courseId');

      for (const t of toClose) {
        await Test.findByIdAndUpdate(t._id, { status: 'inactive' });
        if (t.courseId) {
          await notifyEnrolledStudents(
            t.courseId,
            'test_closed',
            'Test Closed',
            `"${t.testName}" has closed and is no longer accepting submissions.`,
            { link: '/dashboard/student.html#tests' }
          );
        }
        logger.info(`✓ Test closed: ${t.testName}`);
      }
    } catch (error) {
      logger.error('Test scheduler cron error:', error);
    }
  });

  logger.info('✓ Test scheduler cron started (every minute)');
}

/**
 * Assignment Deadline Cron Job
 * Runs every 5 minutes to auto-close published assignments past their deadline (when allowLate=false)
 */
function startAssignmentDeadlineCron() {
  cron.schedule('*/5 * * * *', async () => {
    try {
      const now = new Date();

      const toClose = await Assignment.find({
        deadline: { $lte: now },
        status: 'published',
        allowLate: false,
        isDeleted: { $ne: true }
      }).select('_id title course');

      for (const a of toClose) {
        await Assignment.findByIdAndUpdate(a._id, { status: 'closed' });
        if (a.course) {
          await notifyEnrolledStudents(
            a.course,
            'assignment_closed',
            'Assignment Closed',
            `"${a.title}" has passed its deadline and is now closed.`,
            { link: '/dashboard/student.html#assignments' }
          );
        }
        logger.info(`✓ Assignment auto-closed: ${a.title}`);
      }
    } catch (error) {
      logger.error('Assignment deadline cron error:', error);
    }
  });

  logger.info('✓ Assignment deadline cron started (every 5 minutes)');
}

module.exports = {
  startClassReminderCron,
  startAutoArchiveCron,
  startTestSchedulerCron,
  startAssignmentDeadlineCron
};
