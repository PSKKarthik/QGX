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
  badges: [{
    name: String,
    awardedAt: Date,
  }],
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('User', userSchema);
