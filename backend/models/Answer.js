const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema({
  query: { type: mongoose.Schema.Types.ObjectId, ref: 'Query', required: true },
  answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  userRole: { type: String, enum: ['student', 'teacher', 'admin'], required: true },
  content: { type: String, required: true },
  attachments: [{ type: String }],
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  dislikes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  hearts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  isBestAnswer: { type: Boolean, default: false },
  isDeleted: { type: Boolean, default: false },
  isEdited: { type: Boolean, default: false },
  editedAt: { type: Date, default: null },
  xpAwarded: { type: Boolean, default: false },
  subComments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SubComment' }],
}, { timestamps: true });

module.exports = mongoose.model('Answer', answerSchema);
