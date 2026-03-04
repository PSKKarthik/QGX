const mongoose = require('mongoose');

const testSchema = new mongoose.Schema({
  testId: {
    type: String,
    required: true,
    unique: true,
    uppercase: true
  },
  testName: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    default: ''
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
  teacherName: String,
  
  // Test Configuration
  duration: {
    type: Number, // minutes
    required: true,
    min: 5,
    max: 300
  },
  totalMarks: {
    type: Number,
    required: true,
    min: 1
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard', 'mixed'],
    default: 'medium'
  },
  maxAttempts: {
    type: Number,
    default: 1,
    min: 1
  },
  
  // XP Settings
  xpSettings: {
    baseXP: {
      type: Number,
      default: 500,
      min: 50,
      max: 1000
    },
    showToStudents: {
      type: Boolean,
      default: true
    },
    enabled: {
      type: Boolean,
      default: true
    },
    bonuses: {
      perfectScore: { type: Number, default: 150 },
      firstAttempt: { type: Number, default: 75 },
      firstToSubmit: { type: Number, default: 30 },
      rank1: { type: Number, default: 200 },
      rank2: { type: Number, default: 100 },
      rank3: { type: Number, default: 50 }
    },
    latePenaltyPercent: {
      type: Number,
      default: 25,
      min: 0,
      max: 100
    },
    participationFloor: {
      type: Number,
      default: 50
    }
  },
  
  // Question Formats Used
  formats: [{
    type: String,
    enum: ['mcq', 'msq', 'blanks', 'tf', 'short', 'long', 'code', 'image']
  }],
  
  // Questions (stored as references)
  questions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question'
  }],
  
  // Ghost Mode
  ghostQuestions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question'
  }],
  
  // Anti-Cheat Settings
  antiCheat: {
    ghostMode: { type: Boolean, default: true },
    tabSwitch: { type: Boolean, default: true },
    copyPaste: { type: Boolean, default: true },
    autoSubmit: { type: Boolean, default: true },
    timerWarning: { type: Boolean, default: true },
    questionShuffle: { type: Boolean, default: true },
    optionShuffle: { type: Boolean, default: true },
    fullscreenLock: { type: Boolean, default: true },
    webcamProctoring: {
      enabled: { type: Boolean, default: false },
      intervalMinutes: { type: Number, default: 5 }
    }
  },
  
  // Negative Marking
  negativeMarking: {
    enabled: { type: Boolean, default: false },
    penaltyPerWrong: { type: Number, default: 0.25 },
    appliesTo: {
      type: String,
      enum: ['mcq', 'mcq-tf', 'all-auto'],
      default: 'mcq'
    },
    penalizeUnanswered: { type: Boolean, default: false }
  },
  
  // Answer Reveal
  revealAnswers: {
    type: String,
    enum: ['after_close', 'immediate', 'never'],
    default: 'after_close'
  },
  revealExplanations: {
    type: Boolean,
    default: true
  },
  
  // Status & Visibility
  status: {
    type: String,
    enum: ['draft', 'active', 'inactive', 'completed'],
    default: 'draft'
  },
  visibility: {
    scope: {
      type: String,
      enum: ['batch', 'individual', 'course'],
      default: 'batch'
    },
    batch: String,
    taggedIds: [String], // QGX IDs
    courseStudents: { type: Boolean, default: false }
  },
  
  // Availability Window
  availableFrom: Date,
  availableTill: Date,
  
  // QR Code & Sharing
  qrCode: String, // base64 or URL
  shareableLink: String,
  
  // Forum Integration
  postedToForum: {
    type: Boolean,
    default: false
  },
  forumPostId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Query'
  },
  
  // Alerts & Issues
  redAlerts: [{
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attempt'
    },
    issue: String,
    reportedAt: Date
  }],
  
  // Statistics
  stats: {
    totalAttempts: { type: Number, default: 0 },
    avgScore: { type: Number, default: 0 },
    highestScore: { type: Number, default: 0 },
    lowestScore: { type: Number, default: 0 },
    passRate: { type: Number, default: 0 }
  },
  
  // AI Generation Info
  aiGenerated: {
    type: Boolean,
    default: false
  },
  aiSource: {
    type: String,
    enum: ['topic', 'file', 'course', 'manual'],
    default: 'manual'
  },
  
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Indexes (testId already indexed via unique: true)
testSchema.index({ teacherId: 1, status: 1 });
testSchema.index({ 'visibility.batch': 1, status: 1 });
testSchema.index({ availableFrom: 1, availableTill: 1 });

// Virtual for active status
testSchema.virtual('isActive').get(function() {
  if (this.status !== 'active') return false;
  const now = new Date();
  return now >= this.availableFrom && now <= this.availableTill;
});

// Method to check if student can access
testSchema.methods.canStudentAccess = function(studentQgxId, studentBatch) {
  if (this.status !== 'active') return false;
  
  const now = new Date();
  if (now < this.availableFrom || now > this.availableTill) return false;
  
  if (this.visibility.scope === 'batch') {
    return this.visibility.batch === studentBatch;
  }
  
  if (this.visibility.scope === 'individual') {
    return this.visibility.taggedIds.includes(studentQgxId);
  }
  
  return false;
};

// Method to get question count
testSchema.methods.getQuestionCount = function() {
  return this.questions.length;
};

// Method to get ghost question count
testSchema.methods.getGhostQuestionCount = function() {
  return this.ghostQuestions.length;
};

module.exports = mongoose.model('Test', testSchema);
