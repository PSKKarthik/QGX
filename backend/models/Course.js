const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    default: '',
  },
  type: {
    type: String,
    enum: ['link', 'note', 'pdf', 'ppt', 'doc', 'xls', 'image', 'code', 'txt', 'other'],
    required: true,
  },
  url: {
    type: String,
    default: '',
  },
  content: {
    type: String,
    default: '',
  },
  fileName: {
    type: String,
    default: '',
  },
  fileSize: {
    type: Number,
    default: 0,
  },
  filePath: {
    type: String,
    default: '',
  },
  downloadable: {
    type: Boolean,
    default: true,
  },
  addedAt: {
    type: Date,
    default: Date.now,
  },
});

const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    default: '',
  },
  code: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
  },
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  teacherName: {
    type: String,
    required: true,
  },
  institution: {
    type: String,
    required: true,
  },
  subject: {
    type: String,
    default: '',
    trim: true,
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'archived'],
    default: 'draft',
  },
  materials: [materialSchema],
  enrollmentCount: {
    type: Number,
    default: 0,
  },
  maxStudents: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

courseSchema.index({ teacher: 1 });
courseSchema.index({ institution: 1, status: 1 });
courseSchema.index({ code: 1 });
courseSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Course', courseSchema);
