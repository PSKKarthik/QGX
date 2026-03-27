const Attempt = require('../models/Attempt');
const logger = require('../config/logger');
const Test = require('../models/Test');
const Question = require('../models/Question');
const User = require('../models/User');

// Get all attempts for a test (teacher view)
exports.getTestAttempts = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    // Verify test ownership
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to view these attempts' });
    }
    
    // Get filters from query
    const { status, search, sortBy = 'submittedAt', order = 'desc' } = req.query;
    
    const query = { testId, submittedAt: { $ne: null } };
    
    // Filter by grading status
    if (status === 'pending') {
      query.isPendingManual = true;
    } else if (status === 'graded') {
      query.isPendingManual = false;
    }
    
    // Search by student name or QGX ID
    if (search) {
      query.$or = [
        { studentName: { $regex: search, $options: 'i' } },
        { studentQgxId: { $regex: search, $options: 'i' } }
      ];
    }
    
    const attempts = await Attempt.find(query)
      .populate('studentId', 'fullName qgxId email')
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 });
    
    const summary = attempts.map(attempt => {
      // Compute gradingStatus for frontend compatibility
      let gradingStatus = 'pending';
      if (attempt.gradedAt) gradingStatus = 'graded';
      else if (!attempt.isPendingManual && attempt.autoScore > 0) gradingStatus = 'graded';
      
      // Compute question-level stats
      const answeredCount = attempt.answers ? attempt.answers.filter(a => a.answer !== null && a.answer !== undefined).length : 0;
      const correctCount = attempt.answers ? attempt.answers.filter(a => a.isCorrect === true).length : 0;
      const incorrectCount = answeredCount - correctCount;
      const totalQuestionsCount = attempt.answers ? attempt.answers.length : 0;

      return {
        _id: attempt._id,
        attemptId: attempt.attemptId,
        studentId: attempt.studentId ? {
          _id: attempt.studentId._id,
          name: attempt.studentId.fullName || attempt.studentName,
          email: attempt.studentId.email,
          qgxId: attempt.studentId.qgxId || attempt.studentQgxId
        } : null,
        student: {
          id: attempt.studentId?._id,
          name: attempt.studentName,
          qgxId: attempt.studentQgxId,
          email: attempt.studentId?.email
        },
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        timeSpentSeconds: attempt.timeSpentSeconds,
        totalScore: attempt.totalScore,
        autoScore: attempt.autoScore,
        manualScore: attempt.manualScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        scorePercentage: attempt.scorePercent, // alias for frontend compat
        marksObtained: attempt.totalScore, // alias for frontend compat
        rank: attempt.rank,
        isPassed: attempt.isPassed,
        isPendingManual: attempt.isPendingManual,
        gradingStatus,
        cheatLevel: attempt.cheatLevel,
        cheatScore: attempt.cheatScore,
        antiCheatScore: attempt.cheatScore != null ? attempt.cheatScore : 100, // alias
        correctAnswers: correctCount,
        incorrectAnswers: incorrectCount,
        totalQuestions: totalQuestionsCount,
        xpAwarded: attempt.xpAwarded,
        xpStatus: attempt.xpStatus,
        gradedAt: attempt.gradedAt,
        gradedBy: attempt.gradedBy,
        testId: { totalMarks: attempt.maxScore } // provide testId.totalMarks alias
      };
    });
    
    res.json({ 
      attempts: summary,
      stats: {
        total: attempts.length,
        pending: attempts.filter(a => a.isPendingManual).length,
        graded: attempts.filter(a => !a.isPendingManual).length,
        avgScore: attempts.reduce((sum, a) => sum + a.totalScore, 0) / attempts.length || 0,
        passRate: (attempts.filter(a => a.isPassed).length / attempts.length * 100) || 0
      }
    });
  } catch (error) {
    logger.error('Error fetching test attempts:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get single attempt for grading (teacher view)
exports.getAttemptForGrading = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId)
      .populate('testId')
      .populate('studentId', 'fullName qgxId email batch');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to grade this attempt' });
    }
    
    // Get all questions with student answers
    const questions = await Question.find({
      _id: { $in: attempt.questionOrder }
    });
    
    const questionsWithAnswers = questions.map(question => {
      const studentAnswer = attempt.answers.find(
        a => a.questionId.toString() === question._id.toString()
      );
      
      return {
        _id: question._id,
        questionId: question.questionId,
        type: question.type,
        questionText: question.questionText,
        questionImageUrl: question.questionImageUrl,
        options: question.options,
        correctAnswer: question.correctAnswer,
        blanksAnswers: question.blanksAnswers,
        codingDetails: question.codingDetails,
        marks: question.marks,
        explanation: question.explanation,
        studentAnswer: {
          answer: studentAnswer?.answer,
          isCorrect: studentAnswer?.isCorrect,
          marksAwarded: studentAnswer?.marksAwarded,
          partialCredit: studentAnswer?.partialCredit,
          timeSpentSeconds: studentAnswer?.timeSpentSeconds,
          teacherFeedback: studentAnswer?.teacherFeedback,
          isSkipped: studentAnswer?.isSkipped
        }
      };
    });
    
    res.json({
      attempt: {
        _id: attempt._id,
        attemptId: attempt.attemptId,
        student: {
          id: attempt.studentId._id,
          name: attempt.studentName,
          qgxId: attempt.studentQgxId,
          email: attempt.studentId.email,
          batch: attempt.studentId.batch
        },
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        timeSpentSeconds: attempt.timeSpentSeconds,
        isLate: attempt.isLate,
        isAutoSubmitted: attempt.isAutoSubmitted,
        totalScore: attempt.totalScore,
        autoScore: attempt.autoScore,
        manualScore: attempt.manualScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        rank: attempt.rank,
        isPendingManual: attempt.isPendingManual,
        cheatLevel: attempt.cheatLevel,
        cheatScore: attempt.cheatScore,
        tabSwitchCount: attempt.tabSwitchCount,
        fullscreenExitCount: attempt.fullscreenExitCount,
        tabSwitches: attempt.tabSwitches,
        fullscreenExits: attempt.fullscreenExits,
        webcamPhotos: attempt.webcamPhotos,
        xpAwarded: attempt.xpAwarded,
        xpStatus: attempt.xpStatus,
        xpBreakdown: attempt.xpBreakdown,
        gradedAt: attempt.gradedAt,
        gradedBy: attempt.gradedBy
      },
      test: {
        testName: attempt.testId.testName,
        totalMarks: attempt.testId.totalMarks,
        negativeMarking: attempt.testId.negativeMarking
      },
      questions: questionsWithAnswers
    });
  } catch (error) {
    logger.error('Error fetching attempt for grading:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Grade single question
exports.gradeQuestion = async (req, res) => {
  try {
    const { attemptId, questionId } = req.params;
    const { marksAwarded, feedback } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to grade this attempt' });
    }
    
    // Find the answer entry
    const answerEntry = attempt.answers.find(
      a => a.questionId.toString() === questionId
    );
    
    if (!answerEntry) {
      return res.status(404).json({ message: 'Question not found in this attempt' });
    }
    
    // Get question to validate marks
    const question = await Question.findById(questionId);
    if (!question) {
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Validate marks
    if (marksAwarded < 0 || marksAwarded > question.marks) {
      return res.status(400).json({ 
        message: `Marks must be between 0 and ${question.marks}` 
      });
    }
    
    // Update answer entry
    answerEntry.marksAwarded = marksAwarded;
    answerEntry.isCorrect = marksAwarded === question.marks;
    answerEntry.teacherFeedback = feedback;
    
    await attempt.save();
    
    res.json({
      message: 'Question graded successfully',
      answer: answerEntry
    });
  } catch (error) {
    logger.error('Error grading question:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Finalize grading (calculate final score and award XP)
exports.finalizeGrading = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to finalize this grading' });
    }
    
    // Check if all questions are graded
    const pendingQuestions = attempt.answers.filter(a => 
      !a.isSkipped && (a.marksAwarded === undefined || a.marksAwarded === null)
    );
    
    if (pendingQuestions.length > 0) {
      return res.status(400).json({ 
        message: `${pendingQuestions.length} question(s) still need to be graded` 
      });
    }
    
    // Calculate manual score
    let manualScore = 0;
    attempt.answers.forEach(answer => {
      if (answer.marksAwarded !== undefined && answer.marksAwarded !== null) {
        manualScore += answer.marksAwarded;
      }
    });
    
    attempt.manualScore = manualScore;
    attempt.isPendingManual = false;
    
    // Recalculate total score
    attempt.calculateTotalScore();
    
    // Recalculate rank
    const higherScores = await Attempt.countDocuments({
      testId: attempt.testId._id,
      totalScore: { $gt: attempt.totalScore },
      submittedAt: { $ne: null }
    });
    attempt.rank = higherScores + 1;
    
    // Recalculate XP
    const oldXpAwarded = attempt.xpCollected ? attempt.xpAwarded : 0;
    const xpBreakdown = await attempt.calculateXP(attempt.testId);
    attempt.xpBreakdown = xpBreakdown;
    attempt.xpAwarded = xpBreakdown.total;
    attempt.xpStatus = 'awarded';

    // Award XP to student
    const student = await User.findById(attempt.studentId);
    if (student) {
      // Adjust XP: remove previously collected amount, add new total
      student.xp = (student.xp || 0) - oldXpAwarded + attempt.xpAwarded;
      await student.save();
      attempt.xpCollected = true;
    }

    attempt.gradedAt = new Date();
    attempt.gradedBy = userId;
    
    await attempt.save();
    
    // Update test statistics
    const test = attempt.testId;
    const allAttempts = await Attempt.find({ 
      testId: test._id, 
      submittedAt: { $ne: null } 
    });
    
    const scores = allAttempts.map(a => a.totalScore);
    test.stats.totalAttempts = allAttempts.length;
    test.stats.avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
    test.stats.highestScore = Math.max(...scores);
    test.stats.lowestScore = Math.min(...scores);
    test.stats.passRate = (allAttempts.filter(a => a.isPassed).length / allAttempts.length) * 100;
    
    await test.save();
    
    res.json({
      message: 'Grading finalized successfully',
      result: {
        totalScore: attempt.totalScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        rank: attempt.rank,
        isPassed: attempt.isPassed,
        xpAwarded: attempt.xpAwarded
      }
    });
  } catch (error) {
    logger.error('Error finalizing grading:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Batch grade multiple questions
exports.batchGrade = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { grades } = req.body; // Array of { questionId, marksAwarded, feedback }
    const userId = req.user.id;
    
    if (!Array.isArray(grades)) {
      return res.status(400).json({ message: 'Grades must be an array' });
    }
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to grade this attempt' });
    }
    
    // Get all questions for validation
    const questionIds = grades.map(g => g.questionId);
    const questions = await Question.find({ _id: { $in: questionIds } });
    
    // Apply grades
    for (const grade of grades) {
      const answerEntry = attempt.answers.find(
        a => a.questionId.toString() === grade.questionId
      );
      
      if (!answerEntry) continue;
      
      const question = questions.find(q => q._id.toString() === grade.questionId);
      if (!question) continue;
      
      // Validate marks
      if (grade.marksAwarded < 0 || grade.marksAwarded > question.marks) {
        continue; // Skip invalid grades
      }
      
      answerEntry.marksAwarded = grade.marksAwarded;
      answerEntry.isCorrect = grade.marksAwarded === question.marks;
      answerEntry.teacherFeedback = grade.feedback;
    }
    
    await attempt.save();
    
    res.json({
      message: `${grades.length} questions graded successfully`,
      gradedCount: grades.length
    });
  } catch (error) {
    logger.error('Error batch grading:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Add time extension
exports.addTimeExtension = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { addedMinutes, reason } = req.body;
    const userId = req.user.id;
    
    if (!addedMinutes || addedMinutes <= 0) {
      return res.status(400).json({ message: 'Invalid time extension' });
    }
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Can only extend in-progress attempts
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'Cannot extend time for submitted attempts' });
    }
    
    // Add extension
    attempt.timeExtensions.push({
      addedMinutes,
      reason: reason || 'Time extension granted by teacher',
      addedBy: userId,
      addedAt: new Date()
    });
    
    attempt.totalTimeExtended = (attempt.totalTimeExtended || 0) + (addedMinutes * 60);
    
    await attempt.save();
    
    res.json({
      message: 'Time extension added successfully',
      totalTimeExtended: attempt.totalTimeExtended / 60, // in minutes
      timeExtensions: attempt.timeExtensions
    });
  } catch (error) {
    logger.error('Error adding time extension:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Reset attempt
exports.resetAttempt = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { reason } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Mark as reset
    attempt.wasReset = true;
    attempt.resetReason = reason || 'Reset by teacher';
    attempt.resetBy = userId;
    attempt.resetAt = new Date();
    
    // Remove from total attempts count
    attempt.submittedAt = null;
    
    await attempt.save();
    
    res.json({ message: 'Attempt reset successfully' });
  } catch (error) {
    logger.error('Error resetting attempt:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Export results to CSV
exports.exportResults = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    // Verify test ownership
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    const attempts = await Attempt.find({ 
      testId, 
      submittedAt: { $ne: null } 
    })
    .populate('studentId', 'fullName qgxId email batch')
    .sort({ totalScore: -1 });
    
    // Build CSV data
    const csvRows = [];
    csvRows.push([
      'Rank', 'Student Name', 'QGX ID', 'Email', 'Batch', 'Attempt Number',
      'Submitted At', 'Time Spent (min)', 'Total Score', 'Max Score', 'Percentage',
      'Passed', 'XP Awarded', 'Cheat Level', 'Tab Switches', 'Fullscreen Exits'
    ].join(','));
    
    attempts.forEach(attempt => {
      csvRows.push([
        attempt.rank,
        `"${attempt.studentName}"`,
        attempt.studentQgxId,
        attempt.studentId.email,
        attempt.studentId.batch,
        attempt.attemptNumber,
        attempt.submittedAt.toISOString(),
        Math.round(attempt.timeSpentSeconds / 60),
        attempt.totalScore,
        attempt.maxScore,
        attempt.scorePercent.toFixed(2),
        attempt.isPassed ? 'Yes' : 'No',
        attempt.xpAwarded,
        attempt.cheatLevel,
        attempt.tabSwitchCount,
        attempt.fullscreenExitCount
      ].join(','));
    });
    
    const csv = csvRows.join('\n');
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${test.testName}_results.csv"`);
    res.send(csv);
  } catch (error) {
    logger.error('Error exporting results:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
