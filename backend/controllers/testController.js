const Test = require('../models/Test');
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
    console.error('Create test error:', error);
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

    res.json({ tests });

  } catch (error) {
    console.error('Get teacher tests error:', error);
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

    const test = await Test.findOne(query)
      .populate('courseId', 'courseName courseCode')
      .populate('questions')
      .lean();

    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }

    // Authorization check
    if (userRole === 'teacher' && test.teacherId.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Not authorized to view this test' });
    }

    // For students, check visibility and hide sensitive info
    if (userRole === 'student') {
      const student = await User.findById(userId);
      
      // Check if student can access
      if (!test.canStudentAccess || !test.canStudentAccess(student.qgxId, student.batch)) {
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
    console.error('Get test error:', error);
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
      'revealAnswers', 'revealExplanations', 'visibility'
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
    console.error('Update test error:', error);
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
    console.error('Delete test error:', error);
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
      return res.status(404).json({ message: 'Test not found' });
    }

    // Validation: Must have questions
    if (!test.questions || test.questions.length === 0) {
      return res.status(400).json({ 
        message: 'Cannot activate test without questions' 
      });
    }

    // Validation: Must have visibility settings
    if (!test.visibility.batch && test.visibility.taggedIds.length === 0) {
      return res.status(400).json({ 
        message: 'Please set visibility (batch or tagged students)' 
      });
    }

    // Set availability window
    test.availableFrom = availableFrom ? new Date(availableFrom) : new Date();
    test.availableTill = availableTill ? new Date(availableTill) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // Default 7 days

    test.status = 'active';
    await test.save();

    res.json({
      message: 'Test activated successfully',
      test: test.toObject()
    });

  } catch (error) {
    console.error('Activate test error:', error);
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

    test.status = 'inactive';
    await test.save();

    res.json({ message: 'Test deactivated successfully' });

  } catch (error) {
    console.error('Deactivate test error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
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
        { 'visibility.batch': student.batch },
        { 'visibility.taggedIds': student.qgxId }
      ]
    })
      .populate('courseId', 'courseName courseCode')
      .select('-questions -ghostQuestions') // Don't send questions yet
      .lean();

    // Check which tests student has already attempted
    const testIds = tests.map(t => t._id);
    const attempts = await Attempt.find({
      studentId,
      testId: { $in: testIds }
    }).select('testId attemptNumber submittedAt totalScore');

    // Map attempts to tests
    const testsWithAttempts = tests.map(test => {
      const studentAttempts = attempts.filter(a => a.testId.toString() === test._id.toString());
      return {
        ...test,
        attemptsTaken: studentAttempts.length,
        canAttempt: studentAttempts.length < test.maxAttempts,
        lastAttempt: studentAttempts.length > 0 ? 
          studentAttempts.sort((a, b) => b.submittedAt - a.submittedAt)[0] : null
      };
    });

    res.json({ tests: testsWithAttempts });

  } catch (error) {
    console.error('Get available tests error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== CHECK TEST CODE =====================
exports.checkTestCode = async (req, res) => {
  try {
    const { testCode } = req.body;

    const test = await Test.findOne({ 
      testId: testCode.toUpperCase(),
      status: 'active',
      isDeleted: false 
    })
      .select('testId testName duration totalMarks xpSettings availableFrom availableTill')
      .lean();

    if (!test) {
      return res.status(404).json({ message: 'Invalid test code or test not active' });
    }

    const now = new Date();
    if (now < test.availableFrom || now > test.availableTill) {
      return res.status(400).json({ message: 'Test is not available at this time' });
    }

    res.json({ 
      message: 'Test found',
      test 
    });

  } catch (error) {
    console.error('Check test code error:', error);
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
    console.error('Get test stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
