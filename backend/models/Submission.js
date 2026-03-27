const mongoose = require('mongoose');

const submissionSchema = new mongoose.Schema({
  assignment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Assignment',
    required: true,
  },
  student: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  studentName: {
    type: String,
    required: true,
  },
  attemptNumber: {
    type: Number,
    default: 1,
  },
  submittedAt: {
    type: Date,
    default: Date.now,
  },
  isLate: {
    type: Boolean,
    default: false, // calculated server-side
  },
  textAnswer: {
    type: String,
    default: '',
  },
  fileUrls: {
    type: [String],
    default: [],
  },
  mcqAnswers: {
    type: mongoose.Schema.Types.Mixed, // {Q1: "B", Q2: "A", ...}
    default: {},
  },
  mcqScore: {
    type: Number,
    default: null, // auto-graded
  },
  writtenScore: {
    type: Number,
    default: null, // teacher grades
  },
  fileScore: {
    type: Number,
    default: null, // teacher grades
  },
  totalScore: {
    type: Number,
    default: null,
  },
  maxMarks: {
    type: Number,
    default: 100,
  },
  feedback: {
    type: String,
    default: '',
  },
  xpAwarded: {
    type: Number,
    default: null,
  },
  xpBreakdown: {
    base: { type: Number, default: 0 },
    lateDeduction: { type: Number, default: 0 },
    perfectBonus: { type: Number, default: 0 },
    firstAttemptBonus: { type: Number, default: 0 },
    resubmitDeduction: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
  },
  status: {
    type: String,
    enum: ['submitted', 'graded', 'resubmit-requested'],
    default: 'submitted',
  },
  gradedAt: {
    type: Date,
    default: null,
  },
  gradedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes for common query patterns
submissionSchema.index({ assignment: 1, student: 1, submittedAt: -1 });
submissionSchema.index({ assignment: 1, status: 1 });     // teacher grading view
submissionSchema.index({ student: 1, submittedAt: -1 });  // student history

module.exports = mongoose.model('Submission', submissionSchema);
