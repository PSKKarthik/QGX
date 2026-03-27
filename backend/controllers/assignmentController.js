const Assignment = require('../models/Assignment');
const logger = require('../config/logger');
const Submission = require('../models/Submission');
const User = require('../models/User');
const Course = require('../models/Course');
const { createNotification } = require('./notificationController');

// ===================== CREATE ASSIGNMENT =====================
exports.create = async (req, res) => {
  try {
    const {
      title,
      description,
      course,
      isStandalone,
      submissionTypes,
      mcqQuestions,
      maxMarks,
      xpValue,
      maxAttempts,
      allowResubmit,
      deadline,
      allowLate,
      latePenaltyPercent,
      referenceFiles,
      batch,
    } = req.body;

    if (!title || !deadline) {
      return res.status(400).json({ message: 'Title and deadline are required.' });
    }

    if (!Array.isArray(submissionTypes) || submissionTypes.length === 0) {
      return res.status(400).json({ message: 'At least one submission type must be selected.' });
    }

    const teacher = await User.findById(req.user.id).select('fullName institution batch');
    if (!teacher) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const assignment = await Assignment.create({
      title: title.trim(),
      description: (description || '').trim(),
      teacher: req.user.id,
      teacherName: teacher.fullName,
      course: course || null,
      isStandalone: isStandalone || false,
      submissionTypes,
      mcqQuestions: mcqQuestions || [],
      maxMarks: parseInt(maxMarks) || 100,
      xpValue: parseInt(xpValue) || 500,
      maxAttempts: parseInt(maxAttempts) || 1,
      allowResubmit: allowResubmit === 'true' || allowResubmit === true,
      deadline: new Date(deadline),
      allowLate: allowLate === 'true' || allowLate !== false,
      latePenaltyPercent: parseInt(latePenaltyPercent) || 25,
      referenceFiles: referenceFiles || [],
      institution: teacher.institution,
      batch: batch || teacher.batch || '',
      status: 'draft',
    });

    res.status(201).json({ message: 'Assignment created!', assignment });
  } catch (error) {
    logger.error('Create Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET TEACHER'S ASSIGNMENTS =====================
exports.getTeacherAssignments = async (req, res) => {
  try {
    const { page = 1, status = 'all' } = req.query;
    const limit = 20;
    const skip = (page - 1) * limit;

    let query = { teacher: req.user.id, isDeleted: false };
    if (status !== 'all') query.status = status;

    const total = await Assignment.countDocuments(query);
    const assignments = await Assignment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('course', 'title code')
      .lean();

    res.json({
      assignments,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    logger.error('Get Teacher Assignments Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET STUDENT'S ASSIGNMENTS =====================
exports.getStudentAssignments = async (req, res) => {
  try {
    const { page = 1, status = 'all' } = req.query;
    const limit = 20;
    const skip = (page - 1) * limit;

    // Student sees published assignments from their institution and batch
    const student = await User.findById(req.user.id).select('institution batch');
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    let query = {
      status: 'published',
      isDeleted: false,
      institution: student.institution,
      $or: [
        { batch: '' },
        { batch: student.batch },
      ],
    };

    const total = await Assignment.countDocuments(query);
    const assignments = await Assignment.find(query)
      .sort({ deadline: 1 })
      .skip(skip)
      .limit(limit)
      .populate('course', 'title code')
      .lean();

    // Enrich each assignment with this student's latest submission
    const assignmentIds = assignments.map(a => a._id);
    const mySubmissions = await Submission.find({
      assignment: { $in: assignmentIds },
      student: req.user.id,
    })
      .sort({ submittedAt: -1 })
      .select('assignment status attemptNumber xpAwarded totalScore submittedAt _id')
      .lean();

    // Build a map: assignmentId → latest submission
    const submissionMap = {};
    mySubmissions.forEach(s => {
      const key = s.assignment.toString();
      if (!submissionMap[key]) submissionMap[key] = s; // already sorted latest first
    });

    const enriched = assignments.map(a => ({
      ...a,
      mySubmission: submissionMap[a._id.toString()] || null,
    }));

    res.json({
      assignments: enriched,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    logger.error('Get Student Assignments Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ASSIGNMENT DETAIL =====================
exports.getById = async (req, res) => {
  try {
    const assignment = await Assignment.findById(req.params.id)
      .populate('teacher', 'fullName')
      .populate('course', 'title code');

    if (!assignment || assignment.isDeleted) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    // Access check: teacher can view own, admin can view any, student can view published
    if (req.user.role === 'student' && assignment.status !== 'published') {
      return res.status(403).json({ message: 'Access denied.' });
    }

    res.json({ assignment });
  } catch (error) {
    logger.error('Get Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPDATE ASSIGNMENT (DRAFT) =====================
exports.update = async (req, res) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment || assignment.isDeleted) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    // Only teacher who created or admin can update
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    // Can only update draft assignments
    if (assignment.status !== 'draft') {
      return res.status(400).json({ message: 'Cannot update published assignments.' });
    }

    const {
      title,
      description,
      submissionTypes,
      mcqQuestions,
      maxMarks,
      xpValue,
      maxAttempts,
      allowResubmit,
      deadline,
      allowLate,
      latePenaltyPercent,
    } = req.body;

    if (title) assignment.title = title.trim();
    if (description !== undefined) assignment.description = description.trim();
    if (submissionTypes) assignment.submissionTypes = submissionTypes;
    if (mcqQuestions) assignment.mcqQuestions = mcqQuestions;
    if (maxMarks) assignment.maxMarks = parseInt(maxMarks);
    if (xpValue) assignment.xpValue = parseInt(xpValue);
    if (maxAttempts) assignment.maxAttempts = parseInt(maxAttempts);
    if (allowResubmit !== undefined) assignment.allowResubmit = allowResubmit === 'true' || allowResubmit === true;
    if (deadline) assignment.deadline = new Date(deadline);
    if (allowLate !== undefined) assignment.allowLate = allowLate === 'true' || allowLate !== false;
    if (latePenaltyPercent) assignment.latePenaltyPercent = parseInt(latePenaltyPercent);

    assignment.updatedAt = new Date();
    await assignment.save();

    res.json({ message: 'Assignment updated!', assignment });
  } catch (error) {
    logger.error('Update Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== PUBLISH ASSIGNMENT =====================
exports.publish = async (req, res) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment || assignment.isDeleted) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    // Only teacher who created or admin can publish
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (assignment.status === 'published') {
      return res.status(400).json({ message: 'Assignment already published.' });
    }

    assignment.status = 'published';
    assignment.updatedAt = new Date();
    await assignment.save();

    // Notify all students in the assignment's batch/institution
    const deadline = new Date(assignment.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const students = await User.find({
      role: 'student',
      isApproved: true,
      institution: assignment.institution,
      ...(assignment.batch ? { batch: assignment.batch } : {}),
    }).select('_id').lean();

    for (const student of students) {
      createNotification({
        type: 'assignment_published',
        priority: 'normal',
        recipient: student._id,
        title: 'New Assignment Posted',
        message: `"${assignment.title}" is due by ${deadline}`,
        metadata: { link: '/frontend/pages/assignments/student-assignments.html', assignmentId: assignment._id },
      }).catch(err => logger.error('Notification error (assignment):', err));
    }

    res.json({ message: 'Assignment published!', assignment });
  } catch (error) {
    logger.error('Publish Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE ASSIGNMENT (SOFT) =====================
exports.delete = async (req, res) => {
  try {
    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    // Only teacher who created or admin can delete
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    assignment.isDeleted = true;
    await assignment.save();

    res.json({ message: 'Assignment deleted.' });
  } catch (error) {
    logger.error('Delete Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== ADMIN: GET ALL ASSIGNMENTS =====================
exports.getAllAssignments = async (req, res) => {
  try {
    const { page = 1, institution } = req.query;
    const limit = 20;
    const skip = (page - 1) * limit;

    let query = { isDeleted: false };
    if (institution) query.institution = institution;

    const total = await Assignment.countDocuments(query);
    const assignments = await Assignment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('teacher', 'fullName')
      .populate('course', 'title code');

    res.json({
      assignments,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    logger.error('Get All Assignments Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
