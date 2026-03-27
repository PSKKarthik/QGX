const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: [
      'USER_AUTHORIZED',
      'USER_DISCARDED',
      'USER_CREATED',
      'USER_UPDATED',
      'USER_DELETED',
      'USER_RESTORED',
      'USER_PASSWORD_RESET',
      'USER_EXPORTED',
      'BULK_ACTION',
      'PIN_CHANGED',
      'SETTINGS_UPDATED',
    ],
  },
  targetUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  targetQgxId: String,
  performedBy: {
    type: String,
    default: process.env.ADMIN_USERNAME || 'admin',
  },
  reason: String,
  details: mongoose.Schema.Types.Mixed,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ targetUserId: 1, createdAt: -1 }); // User audit history
auditLogSchema.index({ targetUserId: 1, action: 1 }); // XP audit lookups

module.exports = mongoose.model('AuditLog', auditLogSchema);
