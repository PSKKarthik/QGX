const mongoose = require('mongoose');

// Embedded MCQ Question Schema
const mcqQuestionSchema = new mongoose.Schema({
  questionId: {
    type: String,
    required: true,
  },
  question: {
    type: String,
    required: true,
    trim: true,
  },
  options: {
    A: { type: String, required: true },
    B: { type: String, required: true },
    C: { type: String, required: true },
    D: { type: String, required: true },
  },
  correctAnswer: {
    type: String,
    enum: ['A', 'B', 'C', 'D'],
    required: true,
  },
  marks: {
    type: Number,
    default: 5,
  },
});

// Main Assignment Schema
const assignmentSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    default: '',
  },
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  teacherName: {
    type: String,
    required: true,
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    default: null, // null for standalone assignments
  },
  isStandalone: {
    type: Boolean,
    default: false,
  },
  submissionTypes: {
    type: [String],
    enum: ['text', 'file', 'mcq'],
    required: true,
  },
  mcqQuestions: [mcqQuestionSchema],
  maxMarks: {
    type: Number,
    default: 100,
  },
  xpValue: {
    type: Number,
    default: 500,
  },
  maxAttempts: {
    type: Number,
    default: 1,
  },
  allowResubmit: {
    type: Boolean,
    default: true,
  },
  deadline: {
    type: Date,
    required: true,
  },
  allowLate: {
    type: Boolean,
    default: true,
  },
  latePenaltyPercent: {
    type: Number,
    default: 25,
  },
  referenceFiles: {
    type: [String],
    default: [],
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'closed'],
    default: 'draft',
  },
  institution: {
    type: String,
    required: true,
  },
  batch: {
    type: String,
    default: '',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  isDeleted: {
    type: Boolean,
    default: false,
  },
});

// Indexes for common query patterns
assignmentSchema.index({ teacher: 1, isDeleted: 1, createdAt: -1 }); // teacher listing
assignmentSchema.index({ course: 1, status: 1, isDeleted: 1 });       // student listing by course
assignmentSchema.index({ institution: 1, batch: 1, isDeleted: 1 });   // admin / batch view

module.exports = mongoose.model('Assignment', assignmentSchema);
