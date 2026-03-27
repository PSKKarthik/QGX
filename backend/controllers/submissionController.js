const Submission = require('../models/Submission');
const logger = require('../config/logger');
const Assignment = require('../models/Assignment');
const User = require('../models/User');
const { calculateXP } = require('./xpController');
const { checkBadges } = require('./badgeController');

// ===================== SUBMIT ASSIGNMENT =====================
exports.submit = async (req, res) => {
  try {
    // FormData sends everything as strings; parse accordingly
    const textAnswer = req.body.textAnswer || '';
    const fileUrls = [];

    // Handle uploaded file (from multer)
    if (req.file) {
      // Build a URL path for the uploaded file
      const filePath = `/uploads/submissions/${req.params.id}/${req.file.filename}`;
      fileUrls.push(filePath);
    }

    // mcqAnswers arrives as a JSON string when sent via FormData
    let mcqAnswers = {};
    if (req.body.mcqAnswers) {
      try {
        mcqAnswers = typeof req.body.mcqAnswers === 'string'
          ? JSON.parse(req.body.mcqAnswers)
          : req.body.mcqAnswers;
      } catch (_) {
        mcqAnswers = {};
      }
    }

    const assignmentId = req.params.id;

    const assignment = await Assignment.findById(assignmentId);
    if (!assignment || assignment.isDeleted) {
      return res.status(404).json({ message: 'Assignment not found.' });
    }

    if (assignment.status !== 'published') {
      return res.status(400).json({ message: 'Assignment is not open for submission.' });
    }

    const student = await User.findById(req.user.id).select('fullName');
    if (!student) return res.status(404).json({ message: 'Student not found.' });

    // Check existing submissions to determine attempt number
    const existingSubmissions = await Submission.countDocuments({
      assignment: assignmentId,
      student: req.user.id,
    });

    if (existingSubmissions >= assignment.maxAttempts && !assignment.allowResubmit) {
      return res.status(400).json({ message: 'Maximum attempts reached.' });
    }

    const attemptNumber = existingSubmissions + 1;

    // Calculate isLate
    const now = new Date();
    const isLate = now > assignment.deadline;

    let mcqScore = 0;

    // Auto-grade MCQ if submitted
    if (assignment.submissionTypes.includes('mcq') && mcqAnswers) {
      mcqScore = 0;
      assignment.mcqQuestions.forEach((q) => {
        if (mcqAnswers[q.questionId] === q.correctAnswer) {
          mcqScore += q.marks || 5;
        }
      });
    }

    const submission = await Submission.create({
      assignment: assignmentId,
      student: req.user.id,
      studentName: student.fullName,
      attemptNumber,
      submittedAt: now,
      isLate,
      textAnswer: textAnswer || '',
      fileUrls: fileUrls || [],
      mcqAnswers: mcqAnswers || {},
      mcqScore: assignment.submissionTypes.includes('mcq') ? mcqScore : null,
      maxMarks: assignment.maxMarks,
      status: 'submitted',
    });

    res.status(201).json({ message: 'Assignment submitted!', submission });
  } catch (error) {
    logger.error('Submit Assignment Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET SUBMISSIONS FOR ASSIGNMENT (TEACHER) =====================
exports.getSubmissions = async (req, res) => {
  try {
    const { page = 1 } = req.query;
    const limit = 20;
    const skip = (page - 1) * limit;

    const assignment = await Assignment.findById(req.params.id);
    if (!assignment) return res.status(404).json({ message: 'Assignment not found.' });

    // Check if teacher owns this assignment
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const total = await Submission.countDocuments({ assignment: req.params.id });
    const submissions = await Submission.find({ assignment: req.params.id })
      .sort({ submittedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('student', 'fullName qgxId')
      .lean();

    res.json({
      submissions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    logger.error('Get Submissions Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GRADE SUBMISSION (TEACHER) =====================
exports.gradeSubmission = async (req, res) => {
  try {
    const { writtenScore, fileScore, feedback } = req.body;

    const submission = await Submission.findById(req.params.id).populate('assignment');
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    const assignment = submission.assignment;

    // Check teacher access
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    // Calculate total score
    let totalScore = 0;
    if (submission.mcqScore !== null) totalScore += submission.mcqScore;
    if (writtenScore !== undefined && writtenScore !== null) {
      submission.writtenScore = parseInt(writtenScore);
      totalScore += submission.writtenScore;
    }
    if (fileScore !== undefined && fileScore !== null) {
      submission.fileScore = parseInt(fileScore);
      totalScore += submission.fileScore;
    }

    submission.totalScore = totalScore;
    if (feedback) submission.feedback = feedback.trim();

    // Calculate XP
    const xpBreakdown = calculateXP(submission, assignment);
    submission.xpAwarded = xpBreakdown.total;
    submission.xpBreakdown = xpBreakdown;

    // Award XP to student
    const student = await User.findById(submission.student);
    student.xp = (student.xp || 0) + xpBreakdown.total;

    // Add to course XP
    if (!student.courseXP) student.courseXP = [];
    if (assignment.course) {
      const courseXPEntry = student.courseXP.find(
        (c) => c.courseId && c.courseId.toString() === assignment.course.toString()
      );
      if (courseXPEntry) {
        courseXPEntry.totalXP += xpBreakdown.total;
      } else {
        student.courseXP.push({
          courseId: assignment.course,
          totalXP: xpBreakdown.total,
        });
      }
    }

    await student.save();

    // Check and award badges (non-blocking)
    checkBadges(submission.student.toString()).catch(e => logger.error('Badge check error (submission):', e));

    submission.status = 'graded';
    submission.gradedAt = new Date();
    submission.gradedBy = req.user.id;
    await submission.save();

    res.json({
      message: 'Submission graded!',
      submission,
      xpAwarded: xpBreakdown.total,
    });
  } catch (error) {
    logger.error('Grade Submission Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== REQUEST RESUBMISSION =====================
exports.requestResubmission = async (req, res) => {
  try {
    const { feedback } = req.body;

    const submission = await Submission.findById(req.params.id).populate('assignment');
    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    const assignment = submission.assignment;

    // Check teacher access
    if (req.user.role !== 'admin' && assignment.teacher.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    if (!assignment.allowResubmit) {
      return res.status(400).json({ message: 'Resubmission not allowed.' });
    }

    submission.status = 'resubmit-requested';
    if (feedback) submission.feedback = feedback.trim();
    await submission.save();

    res.json({ message: 'Resubmission requested.', submission });
  } catch (error) {
    logger.error('Request Resubmission Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET STUDENT'S SUBMISSION & FEEDBACK =====================
exports.getStudentSubmission = async (req, res) => {
  try {
    const submission = await Submission.findById(req.params.id)
      .populate('assignment')
      .populate('gradedBy', 'fullName');

    if (!submission) return res.status(404).json({ message: 'Submission not found.' });

    // Check student access
    if (req.user.role === 'student' && submission.student.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    res.json({ submission });
  } catch (error) {
    logger.error('Get Student Submission Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET STUDENT'S SUBMISSIONS FOR AN ASSIGNMENT =====================
exports.getStudentSubmissions = async (req, res) => {
  try {
    const submissions = await Submission.find({
      assignment: req.params.id,
      student: req.user.id,
    }).sort({ submittedAt: -1 });

    res.json({ submissions });
  } catch (error) {
    logger.error('Get Student Submissions Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
