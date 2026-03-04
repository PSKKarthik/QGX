const mongoose = require('mongoose');

const timetableEntrySchema = new mongoose.Schema({
  entryId: {
    type: String,
    required: true,
    unique: true
  },
  topic: {
    type: String,
    required: true,
    trim: true
  },
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    default: null
  },
  teacherId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  teacherName: {
    type: String,
    required: true
  },
  date: {
    type: Date,
    required: true
  },
  startTime: {
    type: String,
    required: true // Format: "HH:MM" (24-hour)
  },
  endTime: {
    type: String,
    required: true // Format: "HH:MM" (24-hour)
  },
  durationMins: {
    type: Number,
    required: true
  },
  type: {
    type: String,
    enum: ['online', 'offline'],
    required: true
  },
  online: {
    platform: {
      type: String,
      default: 'Jitsi Meet'
    },
    jitsiRoom: String,
    customLink: String,
    meetUrl: String
  },
  offline: {
    venue: String,
    attendanceCode: String,
    codeValidFrom: Date,
    codeValidTill: Date
  },
  batch: {
    type: String,
    required: true
  },
  visibleTo: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  xpValue: {
    type: Number,
    default: 10
  },
  xpAwarded: {
    type: Boolean,
    default: false
  },
  xpAwardedAt: Date,
  repeat: {
    type: String,
    enum: ['none', 'daily', 'weekly', 'custom'],
    default: 'none'
  },
  repeatDays: [String], // ['Monday', 'Wednesday', 'Friday']
  recurringSeriesId: String,
  isCancelled: {
    type: Boolean,
    default: false
  },
  cancelReason: String,
  cancelledAt: Date,
  isRescheduled: {
    type: Boolean,
    default: false
  },
  rescheduledFrom: {
    originalDate: Date,
    originalStartTime: String,
    originalEndTime: String
  },
  isCompleted: {
    type: Boolean,
    default: false
  },
  completedAt: Date,
  topicsCovered: String,
  homeworkNote: String,
  nextClassNote: String,
  classNotesUrl: String,
  classNotesContent: String,
  notesUploadedAt: Date,
  recordingLink: String,
  recordingUploadedAt: Date,
  avgFeedbackRating: {
    type: Number,
    default: 0
  },
  totalFeedbacks: {
    type: Number,
    default: 0
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Index for efficient queries
timetableEntrySchema.index({ teacherId: 1, date: 1, isDeleted: 1 }); // Teacher dashboard queries
timetableEntrySchema.index({ batch: 1, date: 1, isDeleted: 1 }); // Student batch queries
timetableEntrySchema.index({ visibleTo: 1, date: 1 });
// entryId index already created by unique: true
timetableEntrySchema.index({ recurringSeriesId: 1 });
timetableEntrySchema.index({ isCompleted: 1, date: 1 }); // Completed class queries
timetableEntrySchema.index({ isCancelled: 1, date: 1 }); // Cancelled class filters
timetableEntrySchema.index({ institution: 1, date: 1 }); // Institution filters

module.exports = mongoose.model('TimetableEntry', timetableEntrySchema);
