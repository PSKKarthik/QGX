const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
  entryId: {
    type: String,
    required: true,
    ref: 'TimetableEntry'
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: 'User'
  },
  studentName: {
    type: String,
    required: true
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5
  },
  comment: {
    type: String,
    trim: true,
    maxlength: 500
  },
  isAnonymous: {
    type: Boolean,
    default: false
  },
  teacherResponse: {
    type: String,
    trim: true,
    maxlength: 300
  },
  teacherRespondedAt: Date
}, {
  timestamps: true
});

// Compound index to prevent duplicate feedback
feedbackSchema.index({ entryId: 1, studentId: 1 }, { unique: true });

// Index for teacher to view feedback
feedbackSchema.index({ entryId: 1, rating: -1 });

module.exports = mongoose.model('Feedback', feedbackSchema);
