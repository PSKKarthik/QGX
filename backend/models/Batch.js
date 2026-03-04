const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema({
  batchId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    // Format: DEPT+YEAR (e.g., CSE2026, ECE2025, MECH2027)
  },
  department: {
    type: String,
    required: true,
    trim: true,
    // e.g., CSE, ECE, MECH, CIVIL, EEE, IT
  },
  fullName: {
    type: String,
    required: true,
    // e.g., "Computer Science and Engineering - 2026 Batch"
  },
  year: {
    type: Number,
    required: true,
    // Admission/joining year: 2026, 2025, etc.
  },
  startDate: {
    type: Date,
    // When this batch started (e.g., July 2026)
  },
  expectedGraduation: {
    type: Date,
    // Expected graduation/completion date
  },
  currentSemester: {
    type: Number,
    default: 1,
    min: 1,
    max: 8,
    // Current semester (1-8 for 4-year courses)
  },
  totalStudents: {
    type: Number,
    default: 0,
    // Count of students in this batch
  },
  status: {
    type: String,
    enum: ['active', 'completed', 'archived'],
    default: 'active',
  },
  institution: {
    type: String,
    required: true,
    // Institution name
  },
  description: {
    type: String,
    trim: true,
    // Optional description/notes about this batch
  },
  coordinators: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    // Teacher IDs who coordinate this batch
  }],
  metadata: {
    classRepresentatives: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      // Student IDs who are CRs
    }],
    specialization: String,
    // e.g., "Data Science", "VLSI", "Robotics" for specialized batches
    tags: [String],
    // Custom tags for organization
  },
  isDeleted: {
    type: Boolean,
    default: false,
  },
  deletedAt: Date,
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
// Note: batchId already indexed via unique: true in schema
batchSchema.index({ department: 1, year: 1 });
batchSchema.index({ institution: 1, status: 1, isDeleted: 1 });
batchSchema.index({ year: 1, isDeleted: 1 });

// Update total students count (call this method when students are added/removed)
batchSchema.methods.updateStudentCount = async function() {
  const User = mongoose.model('User');
  const count = await User.countDocuments({ 
    batch: this.batchId, 
    role: 'student',
    isDeleted: false 
  });
  this.totalStudents = count;
  await this.save();
  return count;
};

// Get all students in this batch
batchSchema.methods.getStudents = async function() {
  const User = mongoose.model('User');
  return await User.find({ 
    batch: this.batchId, 
    role: 'student',
    isDeleted: false 
  }).select('qgxId fullName email phone xp currentStreak');
};

module.exports = mongoose.model('Batch', batchSchema);
