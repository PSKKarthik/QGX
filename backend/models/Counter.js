const mongoose = require('mongoose');

// Counter model for auto-incrementing QGX IDs
// Tracks the last used serial number for each role per year
const counterSchema = new mongoose.Schema({
  // e.g., "26S" for 2026 Student, "26T" for 2026 Teacher
  key: {
    type: String,
    required: true,
    unique: true,
  },
  seq: {
    type: Number,
    default: 0,
  },
});

module.exports = mongoose.model('Counter', counterSchema);
