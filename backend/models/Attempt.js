const mongoose = require('mongoose');

const attemptSchema = new mongoose.Schema({
  attemptId: {
    type: String,
    required: true,
    unique: true
  },
  testId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Test',
    required: true
  },
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  studentName: String,
  studentQgxId: String,
  
  // Attempt Timing
  startedAt: {
    type: Date,
    required: true
  },
  submittedAt: Date,
  timeSpentSeconds: Number,
  isLate: {
    type: Boolean,
    default: false
  },
  isAutoSubmitted: {
    type: Boolean,
    default: false
  },
  
  // Question Shuffle
  shuffleSeed: Number,
  questionOrder: [String], // Array of questionIds in the order shown to student
  optionOrders: {
    type: Map,
    of: [String] // questionId -> [A, C, B, D] shuffled order
  },
  
  // Answers
  answers: [{
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question'
    },
    answer: mongoose.Schema.Types.Mixed, // String, Array, or Object depending on question type
    isCorrect: Boolean,
    marksAwarded: Number,
    timeSpentSeconds: Number,
    isSkipped: { type: Boolean, default: false },
    teacherFeedback: String,
    // For tracking
    answeredAt: Date,
    lastModifiedAt: Date
  }],
  
  // Scoring
  autoScore: {
    type: Number,
    default: 0
  },
  manualScore: {
    type: Number,
    default: 0
  },
  totalScore: {
    type: Number,
    default: 0
  },
  maxScore: Number,
  scorePercent: Number,
  
  // Grading Status
  isPendingManual: {
    type: Boolean,
    default: false
  },
  gradedAt: Date,
  gradedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // XP Calculation
  xpBreakdown: {
    base: Number,
    scoreBonus: Number,
    firstAttemptBonus: Number,
    firstToSubmitBonus: Number,
    rankBonus: Number,
    latePenalty: Number,
    participationFloor: Number,
    total: Number
  },
  xpAwarded: {
    type: Number,
    default: 0
  },
  xpStatus: {
    type: String,
    enum: ['pending', 'awarded', 'none'],
    default: 'pending'
  },
  xpCollected: {
    type: Boolean,
    default: false
  },
  
  // Ranking
  rank: Number,
  isFirstToSubmit: {
    type: Boolean,
    default: false
  },
  
  // Ghost Mode & Cheating Detection
  ghostAnswers: [{
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question'
    },
    answer: mongoose.Schema.Types.Mixed,
    isCorrect: Boolean
  }],
  cheatScore: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  cheatLevel: {
    type: String,
    enum: ['clean', 'low', 'suspicious', 'high', 'detected'],
    default: 'clean'
  },
  
  // Anti-Cheat Tracking
  tabSwitchCount: {
    type: Number,
    default: 0
  },
  tabSwitches: [{
    timestamp: Date,
    duration: Number // seconds away from tab
  }],
  fullscreenExits: [{
    timestamp: Date,
    duration: Number
  }],
  fullscreenExitCount: {
    type: Number,
    default: 0
  },
  
  // Webcam Proctoring
  webcamEnabled: {
    type: Boolean,
    default: false
  },
  webcamPhotos: [{
    url: String,
    capturedAt: Date,
    flagged: { type: Boolean, default: false }
  }],
  
  // Red Alerts
  redAlertSent: {
    type: Boolean,
    default: false
  },
  redAlertReason: String,
  redAlertAt: Date,
  
  // Teacher Controls
  timeExtensions: [{
    addedMinutes: Number,
    reason: String,
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    addedAt: Date
  }],
  totalTimeExtended: {
    type: Number,
    default: 0
  },
  
  // Reset
  wasReset: {
    type: Boolean,
    default: false
  },
  resetReason: String,
  resetBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  resetAt: Date,
  
  // Attempt Number
  attemptNumber: {
    type: Number,
    default: 1
  },
  
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Indexes (attemptId already indexed via unique: true)
attemptSchema.index({ testId: 1, studentId: 1 });
attemptSchema.index({ studentId: 1, submittedAt: -1 });
attemptSchema.index({ testId: 1, totalScore: -1 }); // For ranking

// Virtual for status
attemptSchema.virtual('status').get(function() {
  if (!this.submittedAt) return 'in-progress';
  if (this.isPendingManual) return 'pending-grading';
  return 'graded';
});

// Virtual for pass/fail
attemptSchema.virtual('isPassed').get(function() {
  return this.scorePercent >= 40; // 40% passing criteria
});

// Method to calculate cheat score from ghost questions
attemptSchema.methods.calculateCheatScore = function() {
  if (!this.ghostAnswers || this.ghostAnswers.length === 0) {
    this.cheatScore = 0;
    this.cheatLevel = 'clean';
    return;
  }
  
  const correctGhostAnswers = this.ghostAnswers.filter(ga => ga.isCorrect).length;
  const totalGhostQuestions = this.ghostAnswers.length;
  
  this.cheatScore = (correctGhostAnswers / totalGhostQuestions) * 100;
  
  if (this.cheatScore <= 20) this.cheatLevel = 'clean';
  else if (this.cheatScore <= 40) this.cheatLevel = 'low';
  else if (this.cheatScore <= 60) this.cheatLevel = 'suspicious';
  else if (this.cheatScore <= 80) this.cheatLevel = 'high';
  else this.cheatLevel = 'detected';
};

// Method to calculate total score
attemptSchema.methods.calculateTotalScore = function() {
  this.totalScore = this.autoScore + this.manualScore;
  this.scorePercent = (this.totalScore / this.maxScore) * 100;
};

// Method to calculate XP
attemptSchema.methods.calculateXP = async function(test) {
  const breakdown = {
    base: test.xpSettings.baseXP,
    scoreBonus: 0,
    firstAttemptBonus: 0,
    firstToSubmitBonus: 0,
    rankBonus: 0,
    latePenalty: 0,
    participationFloor: test.xpSettings.participationFloor,
    total: 0
  };
  
  // Base XP (reduced if late)
  if (this.isLate) {
    breakdown.latePenalty = (breakdown.base * test.xpSettings.latePenaltyPercent) / 100;
    breakdown.base -= breakdown.latePenalty;
  }
  
  // Score bonus
  if (this.scorePercent >= 100) {
    breakdown.scoreBonus = test.xpSettings.bonuses.perfectScore;
  } else if (this.scorePercent >= 90) {
    breakdown.scoreBonus = 100;
  } else if (this.scorePercent >= 75) {
    breakdown.scoreBonus = 50;
  }
  
  // First attempt bonus
  if (this.attemptNumber === 1 && this.scorePercent >= 40) {
    breakdown.firstAttemptBonus = test.xpSettings.bonuses.firstAttempt;
  }
  
  // First to submit bonus
  if (this.isFirstToSubmit) {
    breakdown.firstToSubmitBonus = test.xpSettings.bonuses.firstToSubmit;
  }
  
  // Rank bonus
  if (this.rank === 1) {
    breakdown.rankBonus = test.xpSettings.bonuses.rank1;
  } else if (this.rank === 2) {
    breakdown.rankBonus = test.xpSettings.bonuses.rank2;
  } else if (this.rank === 3) {
    breakdown.rankBonus = test.xpSettings.bonuses.rank3;
  }
  
  // Calculate total
  breakdown.total = breakdown.base + breakdown.scoreBonus + 
                    breakdown.firstAttemptBonus + breakdown.firstToSubmitBonus + 
                    breakdown.rankBonus;
  
  // Apply minimum floor
  if (breakdown.total < breakdown.participationFloor) {
    breakdown.total = breakdown.participationFloor;
  }
  
  this.xpBreakdown = breakdown;
  this.xpAwarded = Math.round(breakdown.total);
};

// Method to log tab switch
attemptSchema.methods.logTabSwitch = function() {
  this.tabSwitchCount += 1;
  this.tabSwitches.push({
    timestamp: new Date()
  });
};

// Method to log fullscreen exit
attemptSchema.methods.logFullscreenExit = function() {
  this.fullscreenExitCount += 1;
  this.fullscreenExits.push({
    timestamp: new Date()
  });
};

module.exports = mongoose.model('Attempt', attemptSchema);
