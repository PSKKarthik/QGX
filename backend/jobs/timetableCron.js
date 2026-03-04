const cron = require('node-cron');
const TimetableEntry = require('../models/TimetableEntry');
const User = require('../models/User');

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
          console.log(`📅 Class reminder: ${entry.topic} at ${entry.startTime}`);

          // Get all students in batch
          const students = await User.find({
            batch: entry.batch,
            role: 'student',
            isActive: true
          });

          // TODO: Send notification to each student
          // This would integrate with your notification system
          // For now, just log
          console.log(`   → Reminding ${students.length} students`);

          // You can add notification creation here:
          // await Notification.create({
          //   userId: student._id,
          //   type: 'class-reminder',
          //   title: 'Class Starting Soon',
          //   message: `${entry.topic} starts in 15 minutes at ${entry.startTime}`,
          //   ...
          // });
        }
      }
    } catch (error) {
      console.error('Class reminder cron error:', error);
    }
  });

  console.log('✓ Class reminder cron started (every minute)');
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
        console.log(`📚 Auto-archived ${result.modifiedCount} courses`);
      }
    } catch (error) {
      console.error('Auto-archive cron error:', error);
    }
  });

  console.log('✓ Auto-archive cron started (daily at midnight)');
}

module.exports = {
  startClassReminderCron,
  startAutoArchiveCron
};
