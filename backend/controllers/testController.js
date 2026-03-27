const Test = require('../models/Test');
const logger = require('../config/logger');
const Question = require('../models/Question');
const Attempt = require('../models/Attempt');
const User = require('../models/User');
const Counter = require('../models/Counter');

// ===================== HELPER: GENERATE TEST ID =====================
async function generateTestId(teacherId, courseCode = '') {
  const prefix = courseCode.toUpperCase().substring(0, 3) || 'TST';
  const counter = await Counter.findOneAndUpdate(
    { key: 'testId' },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `${prefix}-${String(counter.seq).padStart(3, '0')}`;
}

// ===================== CREATE TEST =====================
exports.createTest = async (req, res) => {
  try {
    const teacherId = req.user.id;
    const {
      testName,
      description,
      courseId,
      duration,
      totalMarks,
      difficulty,
      maxAttempts,
      xpSettings,
      antiCheat,
      negativeMarking,
      revealAnswers,
      visibility,
      availableFrom,
      availableTill
    } = req.body;

    // Validate required fields
    if (!testName || !duration || !totalMarks) {
      return res.status(400).json({ 
        message: 'Test name, duration, and total marks are required' 
      });
    }

    // Get teacher info
    const teacher = await User.findById(teacherId);
    if (!teacher) {
      return res.status(404).json({ message: 'Teacher not found' });
    }

    // Generate test ID
    const testId = await generateTestId(teacherId, testName);

    // Create test
    const test = new Test({
      testId,
      testName,
      description: description || '',
      courseId: courseId || null,
      teacherId,
      teacherName: teacher.fullName,
      duration,
      totalMarks,
      difficulty: difficulty || 'medium',
      maxAttempts: maxAttempts || 1,
      xpSettings: xpSettings || {},
      antiCheat: antiCheat || {},
      negativeMarking: negativeMarking || {},
      revealAnswers: revealAnswers || 'after_close',
      revealExplanations: true,
      visibility: visibility || { scope: 'batch', batch: '', taggedIds: [] },
      availableFrom: availableFrom || null,
      availableTill: availableTill || null,
      status: 'draft',
      formats: [],
      questions: [],
      ghostQuestions: [],
      redAlerts: [],
      shareableLink: `/tests/join/${testId}`
    });

    await test.save();

    res.status(201).json({
      message: 'Test created successfully',
      test: test.toObject()
    });

  } catch (error) {
    logger.error('Create test error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ALL TESTS (ADMIN) =====================
exports.getAllTestsAdmin = async (req, res) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const query = { isDeleted: false };
    if (status && status !== 'all') query.status = status;
    if (search) {
      query.$or = [
        { testName: { $regex: search, $options: 'i' } },
        { testId: { $regex: search, $options: 'i' } }
      ];
    }

    const [tests, total] = await Promise.all([
      Test.find(query)
        .populate('courseId', 'courseName courseCode')
        .populate('teacherId', 'name fullName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Test.countDocuments(query)
    ]);

    const enrichedTests = tests.map(t => ({
      ...t,
      questionCount: t.questions ? t.questions.length : 0,
      totalAttempts: t.stats?.totalAttempts || 0
    }));

    res.json({
      tests: enrichedTests,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    logger.error('Get all tests admin error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ALL TESTS (TEACHER) =====================
exports.getTeacherTests = async (req, res) => {
  try {
    const teacherId = req.user.id;
    const { status, search } = req.query;

    const query = { teacherId, isDeleted: false };
    
    if (status && status !== 'all') {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { testName: { $regex: search, $options: 'i' } },
        { testId: { $regex: search, $options: 'i' } }
      ];
    }

    const tests = await Test.find(query)
      .populate('courseId', 'courseName courseCode')
      .sort({ createdAt: -1 })
      .lean();

    // Add computed fields that frontend expects
    const enrichedTests = tests.map(t => ({
      ...t,
      questionCount: t.questions ? t.questions.length : 0,
      totalAttempts: t.stats?.totalAttempts || 0
    }));

    res.json({ tests: enrichedTests });

  } catch (error) {
    logger.error('Get teacher tests error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET SINGLE TEST =====================
exports.getTestById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    // Build query - if id is a valid ObjectId, search by both _id and testId
    // Otherwise, only search by testId
    const mongoose = require('mongoose');
    let query = { isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    // First get the Mongoose document (NOT lean) so methods work
    const testDoc = await Test.findOne(query)
      .populate('courseId', 'courseName courseCode')
      .populate('questions');

    if (!testDoc) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Authorization check
    if (userRole === 'teacher' && testDoc.teacherId.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Not authorized to view this test' });
    }

    // Convert to plain object for response
    const test = testDoc.toObject();
    // Add computed fields
    test.questionCount = test.questions ? test.questions.length : 0;

    // For students, check visibility and hide sensitive info
    if (userRole === 'student') {
      const student = await User.findById(userId);
      
      // Check if student can access using the Mongoose model method
      if (!testDoc.canStudentAccess(student.qgxId, student.batch)) {
        return res.status(403).json({ message: 'Test not available to you' });
      }

      // Remove correct answers and ghost question markers for students
      if (test.questions) {
        test.questions = test.questions.map(q => {
          const studentQ = { ...q };
          delete studentQ.correctAnswer;
          delete studentQ.blanksAnswers;
          delete studentQ.isGhost;
          delete studentQ.explanation; // Hide until after submission
          return studentQ;
        });
      }
      delete test.ghostQuestions;
    }

    res.json({ test });

  } catch (error) {
    logger.error('Get test error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== UPDATE TEST =====================
exports.updateTest = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;
    const updates = req.body;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Prevent editing if test is active and has attempts
    if (test.status === 'active' && test.stats.totalAttempts > 0) {
      return res.status(400).json({ 
        message: 'Cannot edit test with existing attempts. Deactivate first or create a new version.' 
      });
    }

    // Update allowed fields
    const allowedUpdates = [
      'testName', 'description', 'duration', 'totalMarks', 'difficulty',
      'maxAttempts', 'xpSettings', 'antiCheat', 'negativeMarking',
      'revealAnswers', 'revealExplanations', 'visibility', 'status'
    ];

    allowedUpdates.forEach(field => {
      if (updates[field] !== undefined) {
        test[field] = updates[field];
      }
    });

    await test.save();

    res.json({
      message: 'Test updated successfully',
      test: test.toObject()
    });

  } catch (error) {
    logger.error('Update test error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== DELETE TEST =====================
exports.deleteTest = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Soft delete
    test.isDeleted = true;
    test.status = 'inactive';
    await test.save();

    res.json({ message: 'Test deleted successfully' });

  } catch (error) {
    logger.error('Delete test error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== ACTIVATE TEST =====================
exports.activateTest = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;
    const { availableFrom, availableTill } = req.body;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      // Try to find the test without teacherId filter to see if it exists
      const anyTest = await Test.findOne({ 
        $or: mongoose.Types.ObjectId.isValid(id) && id.length === 24 
          ? [{ _id: id }, { testId: id }] 
          : [{ testId: id }]
      });
      
      if (anyTest) {
        return res.status(403).json({ 
          message: 'Access denied. You can only activate tests that you created.' 
        });
      }
      
      return res.status(404).json({ message: 'Test not found' });
    }

    // Validation: Must have questions
    if (!test.questions || test.questions.length === 0) {
      return res.status(400).json({ 
        message: 'Cannot activate test without questions' 
      });
    }

    // Validation: Must have visibility settings based on scope
    if (!test.visibility || !test.visibility.scope) {
      return res.status(400).json({ 
        message: 'Please set visibility scope' 
      });
    }

    // Check scope-specific requirements
    if (test.visibility.scope === 'batch' && !test.visibility.batch) {
      return res.status(400).json({ 
        message: 'Please set batch for batch visibility' 
      });
    }

    if (test.visibility.scope === 'individual' && (!test.visibility.taggedIds || test.visibility.taggedIds.length === 0)) {
      return res.status(400).json({ 
        message: 'Please tag at least one student for individual visibility' 
      });
    }

    // Set availability window
    test.availableFrom = availableFrom ? new Date(availableFrom) : new Date();
    test.availableTill = availableTill ? new Date(availableTill) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // Default 7 days

    test.status = 'active';
    
    try {
      await test.save();
    } catch (saveError) {
      logger.error('Failed to activate test:', saveError);
      return res.status(500).json({ 
        message: 'Failed to save test status', 
        error: saveError.message,
        validationErrors: saveError.errors
      });
    }

    res.json({
      message: 'Test activated successfully',
      test: test.toObject()
    });

  } catch (error) {
    logger.error('activateTest error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== DEACTIVATE TEST =====================
exports.deactivateTest = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    const oldStatus = test.status;
    test.status = 'inactive';
    
    try {
      await test.save();
    } catch (saveError) {
      logger.error('Failed to deactivate test:', saveError);
      return res.status(500).json({ 
        message: 'Failed to save test status', 
        error: saveError.message,
        validationErrors: saveError.errors
      });
    }

    res.json({ 
      message: 'Test deactivated successfully',
      test: test.toObject()
    });

  } catch (error) {
    logger.error('deactivateTest error:', error);
    res.status(500).json({ 
      message: 'Server error', 
      error: error.message,
      details: error.toString()
    });
  }
};

// ===================== GET AVAILABLE TESTS (STUDENT) =====================
exports.getAvailableTests = async (req, res) => {
  try {
    const studentId = req.user.id;
    const student = await User.findById(studentId);

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    const now = new Date();

    // Find tests available to this student
    const tests = await Test.find({
      status: 'active',
      isDeleted: false,
      availableFrom: { $lte: now },
      availableTill: { $gte: now },
      $or: [
        // Batch visibility
        { 
          'visibility.scope': 'batch',
          'visibility.batch': student.batch 
        },
        // Individual visibility (tagged students)
        { 
          'visibility.scope': 'individual',
          'visibility.taggedIds': student.qgxId 
        },
        // Course visibility (all course students)
        { 
          'visibility.scope': 'course',
          'visibility.courseStudents': true 
        },
        // Open visibility (anyone can access)
        {
          'visibility.scope': 'open'
        }
      ]
    })
      .populate('courseId', 'courseName courseCode')
      .select('-ghostQuestions') // Keep questions for counting, strip ghostQuestions
      .lean();

    // Check which tests student has already attempted
    const testIds = tests.map(t => t._id);
    const attempts = await Attempt.find({
      studentId,
      testId: { $in: testIds }
    }).select('testId attemptNumber submittedAt totalScore');

    // Map attempts to tests, add questionCount, strip questions array
    const testsWithAttempts = tests.map(test => {
      const studentAttempts = attempts.filter(a => a.testId.toString() === test._id.toString());
      const questionCount = test.questions ? test.questions.length : 0;
      const { questions, ...testWithoutQuestions } = test;
      return {
        ...testWithoutQuestions,
        questionCount,
        attemptsTaken: studentAttempts.length,
        canAttempt: studentAttempts.length < (test.maxAttempts || 1),
        lastAttempt: studentAttempts.length > 0 ? 
          studentAttempts.sort((a, b) => b.submittedAt - a.submittedAt)[0] : null
      };
    });

    res.json({ tests: testsWithAttempts });

  } catch (error) {
    logger.error('Get available tests error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CHECK TEST CODE =====================
exports.checkTestCode = async (req, res) => {
  try {
    const { testCode } = req.body;
    const studentId = req.user.id;
    const student = await User.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });

    const test = await Test.findOne({ 
      testId: testCode.toUpperCase(),
      status: 'active',
      isDeleted: false 
    })
      .select('testId testName duration totalMarks xpSettings availableFrom availableTill visibility')
      .lean();

    if (!test) {
      return res.status(404).json({ message: 'Invalid test code or test not active' });
    }

    const now = new Date();
    if (now < test.availableFrom || now > test.availableTill) {
      return res.status(400).json({ message: 'Test is not available at this time' });
    }

    // Check if student has access based on visibility
    let hasAccess = false;
    
    if (test.visibility.scope === 'batch') {
      hasAccess = test.visibility.batch === student.batch;
    } else if (test.visibility.scope === 'individual') {
      hasAccess = test.visibility.taggedIds?.includes(student.qgxId);
    } else if (test.visibility.scope === 'course') {
      hasAccess = test.visibility.courseStudents === true;
    } else if (test.visibility.scope === 'open') {
      hasAccess = true;
    }

    if (!hasAccess) {
      return res.status(403).json({ 
        message: 'You do not have access to this test. Please contact your teacher.' 
      });
    }

    // Remove visibility from response
    delete test.visibility;

    res.json({ 
      message: 'Test found',
      test 
    });

  } catch (error) {
    logger.error('checkTestCode error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET TEST STATISTICS =====================
exports.getTestStats = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Get all attempts for this test
    const attempts = await Attempt.find({
      testId: test._id,
      submittedAt: { $exists: true }
    })
      .populate('studentId', 'fullName qgxId')
      .sort({ totalScore: -1 })
      .lean();

    // Calculate statistics
    const stats = {
      totalAttempts: attempts.length,
      avgScore: 0,
      highestScore: 0,
      lowestScore: test.totalMarks,
      passRate: 0,
      pendingGrading: 0,
      attempts: attempts.map((att, index) => ({
        rank: index + 1,
        studentName: att.studentId.fullName,
        studentQgxId: att.studentId.qgxId,
        score: att.totalScore,
        scorePercent: att.scorePercent,
        submittedAt: att.submittedAt,
        isPendingManual: att.isPendingManual,
        cheatLevel: att.cheatLevel
      }))
    };

    if (attempts.length > 0) {
      const totalScore = attempts.reduce((sum, att) => sum + att.totalScore, 0);
      stats.avgScore = totalScore / attempts.length;
      stats.highestScore = Math.max(...attempts.map(a => a.totalScore));
      stats.lowestScore = Math.min(...attempts.map(a => a.totalScore));
      
      const passed = attempts.filter(a => a.scorePercent >= 40).length;
      stats.passRate = (passed / attempts.length) * 100;
      
      stats.pendingGrading = attempts.filter(a => a.isPendingManual).length;
    }

    res.json({ stats });

  } catch (error) {
    logger.error('Get test stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== GET ACTIVE STUDENTS =====================
exports.getActiveStudents = async (req, res) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;

    // Build query - check if id is a valid ObjectId
    const mongoose = require('mongoose');
    let query = { teacherId, isDeleted: false };
    
    if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
      query.$or = [{ _id: id }, { testId: id }];
    } else {
      query.testId = id;
    }

    const test = await Test.findOne(query);

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Get all active attempts (not submitted yet)
    const activeAttempts = await Attempt.find({
      testId: test._id,
      submittedAt: { $exists: false },
      status: 'in-progress'
    })
      .populate('studentId', 'fullName qgxId email profilePic')
      .sort({ startTime: -1 })
      .lean();

    // Calculate time remaining and progress for each attempt
    const activeStudents = activeAttempts.map(attempt => {
      const startTime = new Date(attempt.startTime);
      const currentTime = new Date();
      const elapsedMinutes = Math.floor((currentTime - startTime) / (1000 * 60));
      const timeRemaining = Math.max(test.duration - elapsedMinutes, 0);
      
      const answeredQuestions = attempt.answers ? attempt.answers.length : 0;
      const totalQuestions = test.questionCount || 0;
      const progress = totalQuestions > 0 ? Math.round((answeredQuestions / totalQuestions) * 100) : 0;

      return {
        attemptId: attempt._id,
        student: {
          id: attempt.studentId._id,
          name: attempt.studentId.fullName,
          qgxId: attempt.studentId.qgxId,
          email: attempt.studentId.email,
          profilePic: attempt.studentId.profilePic
        },
        startTime: attempt.startTime,
        timeElapsed: elapsedMinutes,
        timeRemaining,
        progress,
        answeredQuestions,
        totalQuestions,
        tabSwitches: attempt.tabSwitchCount || 0,
        fullscreenExits: attempt.fullscreenExitCount || 0,
        antiCheatScore: 100 - (attempt.cheatScore || 0),
        cheatLevel: attempt.cheatLevel || 'none'
      };
    });

    res.json({ 
      test: {
        id: test._id,
        testId: test.testId,
        title: test.testName,
        duration: test.duration,
        questionCount: test.questionCount
      },
      activeCount: activeStudents.length,
      activeStudents 
    });

  } catch (error) {
    logger.error('Get active students error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
