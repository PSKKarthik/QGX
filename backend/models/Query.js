const mongoose = require('mongoose');

const querySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  attachments: [{ type: String }],
  askedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  isAnonymous: { type: Boolean, default: false },
  tags: [{ type: String, lowercase: true, trim: true }],
  linkedTo: {
    type: { type: String, enum: ['general', 'course', 'material'], default: 'general' },
    refId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
  answers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Answer' }],
  bestAnswer: { type: mongoose.Schema.Types.ObjectId, ref: 'Answer', default: null },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  dislikes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  hearts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  views: { type: Number, default: 0 },
  trendingScore: { type: Number, default: 0 },
  isTrending: { type: Boolean, default: false },
  isPublicForum: { type: Boolean, default: false },
  forumCategory: { type: String, default: null },
  isPinned: { type: Boolean, default: false },
  isFeatured: { type: Boolean, default: false },
  isDeleted: { type: Boolean, default: false },
  isEdited: { type: Boolean, default: false },
  editedAt: { type: Date, default: null },
  isClosed: { type: Boolean, default: false },
  isHidden: { type: Boolean, default: false },
  reportedBy: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, enum: ['Spam', 'Inappropriate', 'Harassment', 'Wrong info', 'Off topic', 'Other'], default: 'Other' },
    reportedAt: { type: Date, default: Date.now },
  }],
  bookmarkedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  xpAwardedToAsker: { type: Boolean, default: false },
  xpAwardedAt10Likes: { type: Boolean, default: false },
}, { timestamps: true });

// Performance indexes for query forum
querySchema.index({ course: 1, createdAt: -1 }); // Course-specific queries
querySchema.index({ askedBy: 1, createdAt: -1 }); // User's queries
querySchema.index({ isPublicForum: 1, createdAt: -1 }); // Public forum listing
querySchema.index({ trendingScore: -1, isTrending: 1 }); // Trending queries
querySchema.index({ isPinned: -1, createdAt: -1 }); // Pinned queries first
querySchema.index({ tags: 1 }); // Tag-based searches
querySchema.index({ isDeleted: 1, createdAt: -1 }); // Active queries

module.exports = mongoose.model('Query', querySchema);
