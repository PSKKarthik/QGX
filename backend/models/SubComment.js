const mongoose = require('mongoose');

const subCommentSchema = new mongoose.Schema({
  answer: { type: mongoose.Schema.Types.ObjectId, ref: 'Answer', required: true },
  postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  content: { type: String, required: true, trim: true },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  dislikes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  parentSubComment: { type: mongoose.Schema.Types.ObjectId, ref: 'SubComment', default: null },
  isDeleted: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('SubComment', subCommentSchema);
