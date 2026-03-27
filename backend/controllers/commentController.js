const Comment = require('../models/Comment');
const logger = require('../config/logger');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');

// ===================== POST COMMENT =====================

exports.postComment = async (req, res) => {
  try {
    const { courseId, materialId } = req.params;
    const { content } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Comment cannot be empty.' });
    }

    // Students must be enrolled; teachers must be the course teacher
    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found.' });

    if (req.user.role === 'student') {
      const enrollment = await Enrollment.findOne({ course: courseId, student: req.user.id });
      if (!enrollment) return res.status(403).json({ message: 'Not enrolled in this course.' });
    } else if (req.user.role === 'teacher') {
      if (String(course.teacher) !== req.user.id) {
        return res.status(403).json({ message: 'Not your course.' });
      }
    }

    // Verify the material exists
    const material = course.materials.id(materialId);
    if (!material) return res.status(404).json({ message: 'Material not found.' });

    const comment = new Comment({
      courseId,
      materialId,
      userId: req.user.id,
      userName: req.user.fullName || req.user.name || 'User',
      userRole: req.user.role,
      content: content.trim(),
    });

    await comment.save();

    // Award XP to the student who commented (10 XP)
    if (req.user.role === 'student') {
      const COMMENT_XP = 10;
      await User.findByIdAndUpdate(req.user.id, { $inc: { xp: COMMENT_XP } });
      const { createNotification } = require('./notificationController');
      createNotification({
        type: 'xp_gained',
        recipient: req.user.id,
        title: '+10 XP for Comment!',
        message: `You earned 10 XP for commenting on "${material.title}"`,
        metadata: { xpAmount: COMMENT_XP },
      }).catch(err => logger.error('Notification error (comment XP):', err));
    }

    // If a teacher replies, notify the students who commented on the same material (+20 XP for each)
    if (req.user.role === 'teacher' || req.user.role === 'admin') {
      // Find students who have commented on this material (distinct)
      const studentComments = await Comment.find({
        courseId,
        materialId,
        userRole: 'student',
        isDeleted: false,
      }).distinct('userId');

      const TEACHER_REPLY_XP = 20;
      const { createNotification } = require('./notificationController');
      for (const studentId of studentComments) {
        if (String(studentId) !== req.user.id) {
          await User.findByIdAndUpdate(studentId, { $inc: { xp: TEACHER_REPLY_XP } });
          createNotification({
            type: 'xp_gained',
            recipient: studentId,
            title: '+20 XP — Teacher replied!',
            message: `Your teacher commented on "${material.title}" in ${course.title}`,
            metadata: { xpAmount: TEACHER_REPLY_XP, courseId },
          }).catch(err => logger.error('Notification error (teacher reply XP):', err));
        }
      }
    }

    res.status(201).json({ comment });
  } catch (error) {
    logger.error('Post Comment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET COMMENTS =====================

exports.getComments = async (req, res) => {
  try {
    const { courseId, materialId } = req.params;
    const comments = await Comment.find({ courseId, materialId, isDeleted: false })
      .sort({ createdAt: 1 })
      .lean();
    res.json({ comments });
  } catch (error) {
    logger.error('Get Comments Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE COMMENT =====================

exports.deleteComment = async (req, res) => {
  try {
    const { commentId } = req.params;
    const comment = await Comment.findOne({ _id: commentId, isDeleted: false });
    if (!comment) return res.status(404).json({ message: 'Comment not found.' });

    // Allow owner, course teacher, or admin to delete
    if (String(comment.userId) !== req.user.id && req.user.role !== 'admin') {
      // Check if teacher owns the course
      if (req.user.role === 'teacher') {
        const course = await Course.findById(comment.courseId).select('teacher');
        if (!course || String(course.teacher) !== req.user.id) {
          return res.status(403).json({ message: 'Not allowed.' });
        }
      } else {
        return res.status(403).json({ message: 'Not allowed.' });
      }
    }

    comment.isDeleted = true;
    await comment.save();
    res.json({ message: 'Comment deleted.' });
  } catch (error) {
    logger.error('Delete Comment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
