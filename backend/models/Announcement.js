const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  content: {
    type: String,
    required: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  createdByName: {
    type: String,
    default: 'Admin',
  },
  createdByRole: {
    type: String,
    enum: ['admin', 'teacher'],
    default: 'teacher',
  },
  targetAudience: {
    type: String,
    enum: ['all', 'students', 'teachers'],
    default: 'all',
  },
  priority: {
    type: String,
    enum: ['normal', 'important', 'urgent'],
    default: 'normal',
  },
  institution: {
    type: String,
    default: '',
  },
  isDeleted: {
    type: Boolean,
    default: false,
  },
  requiresAcknowledgement: {
    type: Boolean,
    default: false,
  },
  seenBy: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    seenAt: { type: Date, default: Date.now },
  }],
  acknowledgedBy: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    acknowledgedAt: { type: Date, default: Date.now },
  }],
  updatedAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

announcementSchema.index({ isDeleted: 1, targetAudience: 1, createdAt: -1 });
announcementSchema.index({ createdAt: -1 });
announcementSchema.index({ targetAudience: 1 });

module.exports = mongoose.model('Announcement', announcementSchema);
