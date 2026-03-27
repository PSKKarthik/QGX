const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const Enrollment = require('../models/Enrollment');
const mongoose = require('mongoose');

// POST /api/progress/time-spent
// Accumulates time-spent seconds on a course enrollment (fire-and-forget analytics)
router.post('/time-spent', authGuard, roleGuard('student'), async (req, res) => {
  try {
    const { courseId, materialId, seconds } = req.body;
    if (!courseId || !seconds || typeof seconds !== 'number' || seconds <= 0) {
      return res.status(400).json({ message: 'Invalid payload' });
    }
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid courseId' });
    }
    await Enrollment.updateOne(
      { course: courseId, student: req.user.id },
      { $inc: { totalTimeSpentSeconds: Math.min(Math.floor(seconds), 86400) } }
    );
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Progress time-spent error:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
