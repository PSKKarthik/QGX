const Feedback = require('../models/Feedback');
const logger = require('../config/logger');
const TimetableEntry = require('../models/TimetableEntry');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const { createNotification } = require('./notificationController');

// ===================== SUBMIT FEEDBACK =====================
exports.submitFeedback = async (req, res) => {
  try {
    const { entryId, rating, comment, isAnonymous } = req.body;

    if (!entryId || !rating) {
      return res.status(400).json({ message: 'Entry ID and rating are required' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    // Check if class exists and is completed
    const entry = await TimetableEntry.findOne({ entryId });
    if (!entry) {
      return res.status(404).json({ message: 'Class not found' });
    }

    if (!entry.isCompleted) {
      return res.status(400).json({ message: 'Can only provide feedback for completed classes' });
    }

    // Check if student attended the class
    const attendance = await Attendance.findOne({
      entryId,
      studentId: req.user.id
    });

    if (!attendance) {
      return res.status(403).json({ message: 'You must attend the class to provide feedback' });
    }

    // Check if feedback already exists
    const existingFeedback = await Feedback.findOne({
      entryId,
      studentId: req.user.id
    });

    const student = await User.findById(req.user.id);

    if (existingFeedback) {
      // Update existing feedback
      existingFeedback.rating = rating;
      existingFeedback.comment = comment || '';
      existingFeedback.isAnonymous = isAnonymous || false;
      await existingFeedback.save();

      // Recalculate average rating
      await updateAverageRating(entryId);

      return res.json({
        message: 'Feedback updated successfully',
        feedback: existingFeedback
      });
    }

    // Create new feedback
    const feedback = await Feedback.create({
      entryId,
      studentId: req.user.id,
      studentName: student.name || student.fullName || 'Student',
      rating,
      comment: comment || '',
      isAnonymous: isAnonymous || false
    });

    // Update average rating in timetable entry
    await updateAverageRating(entryId);

    // Send notification to teacher about new feedback
    try {
      const ratingStars = '⭐'.repeat(rating);
      await createNotification({
        type: 'feedback_received',
        priority: 'medium',
        recipient: entry.teacherId,
        sender: isAnonymous ? null : req.user.id,
        title: 'New Feedback Received',
        message: `You received ${ratingStars} (${rating}/5) feedback for "${entry.topic}".`,
        metadata: {
          entryId: entry._id,
          rating: rating,
          feedbackId: feedback._id,
          link: '/pages/dashboard/teacher.html?section=feedback'
        }
      });
      console.log('✓ Sent feedback notification to teacher');
    } catch (notifError) {
      logger.error('Error sending feedback notification:', notifError);
    }

    res.status(201).json({
      message: 'Feedback submitted successfully',
      feedback
    });
  } catch (error) {
    logger.error('Submit feedback error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET FEEDBACK FOR A CLASS =====================
exports.getClassFeedback = async (req, res) => {
  try {
    const { entryId } = req.params;

    const entry = await TimetableEntry.findOne({ entryId });
    if (!entry) {
      return res.status(404).json({ message: 'Class not found' });
    }

    // Check authorization (teacher or admin)
    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    const feedbacks = await Feedback.find({ entryId })
      .sort({ rating: -1, createdAt: -1 });

    // Calculate rating distribution
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    feedbacks.forEach(f => {
      distribution[f.rating]++;
    });

    res.json({
      feedbacks,
      avgRating: entry.avgFeedbackRating || 0,
      totalFeedbacks: entry.totalFeedbacks || 0,
      distribution
    });
  } catch (error) {
    logger.error('Get feedback error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET MY FEEDBACK FOR A CLASS =====================
exports.getMyFeedback = async (req, res) => {
  try {
    const { entryId } = req.params;

    const feedback = await Feedback.findOne({
      entryId,
      studentId: req.user.id
    });

    if (!feedback) {
      return res.json({ feedback: null });
    }

    res.json({ feedback });
  } catch (error) {
    logger.error('Get my feedback error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== TEACHER RESPONDS TO FEEDBACK =====================
exports.respondToFeedback = async (req, res) => {
  try {
    const { feedbackId } = req.params;
    const { response } = req.body;

    const feedback = await Feedback.findById(feedbackId).populate({
      path: 'entryId',
      model: 'TimetableEntry'
    });

    if (!feedback) {
      return res.status(404).json({ message: 'Feedback not found' });
    }

    const entry = await TimetableEntry.findOne({ entryId: feedback.entryId });
    
    // Check authorization
    if (entry.teacherId.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized' });
    }

    feedback.teacherResponse = response;
    feedback.teacherRespondedAt = new Date();
    await feedback.save();

    res.json({
      message: 'Response submitted successfully',
      feedback
    });
  } catch (error) {
    logger.error('Respond to feedback error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Helper function to update average rating
async function updateAverageRating(entryId) {
  const feedbacks = await Feedback.find({ entryId });
  const totalFeedbacks = feedbacks.length;

  if (totalFeedbacks === 0) {
    await TimetableEntry.updateOne(
      { entryId },
      { avgFeedbackRating: 0, totalFeedbacks: 0 }
    );
    return;
  }

  const totalRating = feedbacks.reduce((sum, f) => sum + f.rating, 0);
  const avgRating = totalRating / totalFeedbacks;

  await TimetableEntry.updateOne(
    { entryId },
    {
      avgFeedbackRating: Math.round(avgRating * 10) / 10, // Round to 1 decimal
      totalFeedbacks
    }
  );
}
