const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema({
  attendanceId: {
    type: String,
    required: true,
    unique: true
  },
  entryId: {
    type: String,
    required: true,
    ref: 'TimetableEntry'
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  studentName: {
    type: String,
    required: true
  },
  batch: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ['online', 'offline'],
    required: true
  },
  markedAt: {
    type: Date,
    default: Date.now
  },
  isLate: {
    type: Boolean,
    default: false
  },
  isFirstToJoin: {
    type: Boolean,
    default: false
  },
  xpStatus: {
    type: String,
    enum: ['pending', 'awarded', 'none'],
    default: 'pending'
  },
  xpAwarded: {
    type: Number,
    default: 0
  },
  xpCollected: {
    type: Boolean,
    default: false
  },
  method: {
    type: String,
    enum: ['jitsi-click', 'link-click', 'code-entry', 'manual'],
    required: true
  },
  lateJoinMinutes: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Indexes for fast queries
attendanceSchema.index({ studentId: 1, entryId: 1 }, { unique: true }); // One attendance per student per class
attendanceSchema.index({ entryId: 1 });
attendanceSchema.index({ studentId: 1 });
attendanceSchema.index({ batch: 1 });
attendanceSchema.index({ markedAt: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
