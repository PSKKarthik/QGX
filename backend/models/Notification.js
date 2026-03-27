const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  // Notification type
  type: {
    type: String,
    required: true,
    enum: [
      'class_cancelled',
      'class_rescheduled',
      'class_reminder',
      'notes_uploaded',
      'recording_added',
      'feedback_received',
      'badge_earned',
      'milestone_achieved',
      'announcement',
      'xp_awarded',
      'streak_milestone',
      'query_answered',
      'reply_received',
      'test_opened',
      'test_closed',
      'assignment_closed',
      'new_message'
    ]
  },

  // Priority level
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
  },

  // Recipient user ID
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },

  // Sender user ID (if applicable)
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  // Notification title
  title: {
    type: String,
    required: true
  },

  // Notification message
  message: {
    type: String,
    required: true
  },

  // Metadata (flexible object for type-specific data)
  metadata: {
    // For class-related notifications
    entryId: mongoose.Schema.Types.ObjectId,
    
    // For badge-related notifications
    badgeId: String,
    badgeName: String,
    badgeIcon: String,
    
    // For XP-related notifications
    xpAmount: Number,
    
    // For query-related notifications
    queryId: mongoose.Schema.Types.ObjectId,
    answerId: mongoose.Schema.Types.ObjectId,
    
    // For feedback notifications
    feedbackId: mongoose.Schema.Types.ObjectId,
    rating: Number,
    
    // Generic link
    link: String,
    
    // Any additional data
    extra: mongoose.Schema.Types.Mixed
  },

  // Read status
  isRead: {
    type: Boolean,
    default: false,
    index: true
  },

  // Action taken (clicked/opened)
  actionTaken: {
    type: Boolean,
    default: false
  },

  // Delete flag
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Compound index for efficient queries
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, isDeleted: 1, createdAt: -1 });

// Static method to create notification
notificationSchema.statics.createNotification = async function(data) {
  try {
    const notification = await this.create(data);
    return notification;
  } catch (error) {
    console.error('Error creating notification:', error);
    throw error;
  }
};

// Method to mark as read
notificationSchema.methods.markAsRead = async function() {
  this.isRead = true;
  await this.save();
  return this;
};

// Method to mark action taken
notificationSchema.methods.markActionTaken = async function() {
  this.actionTaken = true;
  this.isRead = true;
  await this.save();
  return this;
};

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;
