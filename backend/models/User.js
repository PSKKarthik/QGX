const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  qgxId: {
    type: String,
    required: true,
    unique: true,
  },
  fullName: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  phone: {
    type: String,
    required: true,
    unique: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ['student', 'teacher'],
    required: true,
  },
  institution: {
    type: String,
    required: true,
  },
  batch: {
    type: String,
    trim: true,
    // Format: DEPT+YEAR (e.g., CSE2026, ECE2025, MECH2027)
    // Only for students - teachers don't have batch
  },
  department: {
    type: String,
    trim: true,
    // Department for teachers (e.g., CSE, ECE, MECH)
  },
  subject: {
    type: String,
    trim: true,
    // Subject specialty for teachers (e.g., Mathematics, Physics)
  },
  isApproved: {
    type: Boolean,
    default: false,
  },
  status: {
    type: String,
    enum: ['active', 'pending', 'suspended'],
    default: 'pending',
  },
  isDeleted: {
    type: Boolean,
    default: false,
  },
  deletedAt: Date,
  adminNotes: {
    type: String,
    default: '',
  },
  tags: [{
    type: String,
  }],
  isPinned: {
    type: Boolean,
    default: false,
  },
  lastLogin: Date,
  mustChangePassword: {
    type: Boolean,
    default: false,
  },
  isEmailVerified: {
    type: Boolean,
    default: false,
  },
  isPhoneVerified: {
    type: Boolean,
    default: false,
  },
  // OTP fields
  emailOtp: {
    code: String,
    expiresAt: Date,
    attempts: { type: Number, default: 0 },
  },
  phoneOtp: {
    code: String,
    expiresAt: Date,
    attempts: { type: Number, default: 0 },
  },
  // Password reset
  resetPin: {
    code: String,
    expiresAt: Date,
    attempts: { type: Number, default: 0 },
  },
  // Gamification
  xp: {
    type: Number,
    default: 0,
  },
  courseXP: [{
    courseId: mongoose.Schema.Types.ObjectId,
    totalXP: { type: Number, default: 0 },
  }],
  badges: [{
    name: String,
    awardedAt: Date,
  }],
  // Streak tracking
  currentStreak: {
    type: Number,
    default: 0,
  },
  longestStreak: {
    type: Number,
    default: 0,
  },
  lastAttendanceDate: {
    type: Date,
    default: null,
  },
  streakMilestones: [{
    days: Number,
    achievedAt: Date,
    bonusXP: Number,
  }],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Performance indexes for common queries
userSchema.index({ role: 1, isApproved: 1, isDeleted: 1 }); // User list queries
userSchema.index({ batch: 1, institution: 1, isDeleted: 1 }); // Batch/institution filters
userSchema.index({ xp: -1 }); // Leaderboard sorting
userSchema.index({ currentStreak: -1 }); // Streak leaderboard
// Note: email and qgxId already indexed via unique: true in schema

module.exports = mongoose.model('User', userSchema);
