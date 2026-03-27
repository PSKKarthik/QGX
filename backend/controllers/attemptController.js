const Attempt = require('../models/Attempt');
const logger = require('../config/logger');
const Test = require('../models/Test');
const Question = require('../models/Question');
const User = require('../models/User');
const Counter = require('../models/Counter');

// Helper: Generate unique attempt ID
const generateAttemptId = async () => {
  const counter = await Counter.findOneAndUpdate(
    { key: 'attemptId' },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `ATT-${String(counter.seq).padStart(5, '0')}`;
};

// Helper: Shuffle array using seed for reproducibility
const seededShuffle = (array, seed) => {
  const shuffled = [...array];
  let currentSeed = seed;
  
  for (let i = shuffled.length - 1; i > 0; i--) {
    currentSeed = (currentSeed * 9301 + 49297) % 233280;
    const j = Math.floor((currentSeed / 233280) * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  
  return shuffled;
};

// Start test attempt
exports.startAttempt = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    // Get student info
    const student = await User.findById(userId);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    
    // Get test
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    // Check if test is active and available
    if (test.status !== 'active') {
      return res.status(400).json({ message: 'Test is not active' });
    }
    
    const now = new Date();
    if (now < test.availableFrom || now > test.availableTill) {
      return res.status(400).json({ message: 'Test is not available at this time' });
    }
    
    // Check if student has access
    const hasAccess = test.canStudentAccess(student.qgxId, student.batch);
    if (!hasAccess) {
      return res.status(403).json({ message: 'You do not have access to this test' });
    }
    
    // Check for existing in-progress attempt
    const existingAttempt = await Attempt.findOne({
      testId,
      studentId: userId,
      submittedAt: null
    });
    
    if (existingAttempt) {
      return res.status(400).json({
        message: 'You have an in-progress attempt for this test',
        attemptId: existingAttempt._id
      });
    }
    
    // Check attempt limit
    const previousAttempts = await Attempt.countDocuments({
      testId,
      studentId: userId,
      submittedAt: { $ne: null }
    });
    
    if (previousAttempts >= test.maxAttempts) {
      return res.status(400).json({
        message: `You have exhausted all ${test.maxAttempts} attempts for this test`
      });
    }
    
    // Fetch all questions (regular + ghost)
    const regularQuestions = await Question.find({
      _id: { $in: test.questions }
    }).select('_id');
    
    const ghostQuestions = await Question.find({
      _id: { $in: test.ghostQuestions }
    }).select('_id');
    
    // Generate shuffle seed based on student ID and timestamp
    const shuffleSeed = parseInt(userId.slice(-6), 16) + Date.now();
    
    // Shuffle questions if enabled
    let questionOrder = regularQuestions.map(q => q._id);
    if (test.antiCheat.questionShuffle) {
      questionOrder = seededShuffle(questionOrder, shuffleSeed);
    }
    
    // Shuffle options for each question if enabled
    const optionOrders = new Map();
    if (test.antiCheat.optionShuffle) {
      const allQuestions = await Question.find({
        _id: { $in: regularQuestions.map(q => q._id) }
      });
      
      for (const question of allQuestions) {
        if (question.type === 'mcq' || question.type === 'msq') {
          const options = Object.keys(question.options);
          const shuffledOptions = seededShuffle(options, shuffleSeed + question._id.toString().charCodeAt(0));
          optionOrders.set(question._id.toString(), shuffledOptions);
        }
      }
    }
    
    // Generate attempt ID
    const attemptId = await generateAttemptId();
    
    // Create attempt
    const attempt = new Attempt({
      attemptId,
      testId,
      studentId: userId,
      studentName: student.fullName,
      studentQgxId: student.qgxId,
      startedAt: new Date(),
      shuffleSeed,
      questionOrder,
      optionOrders: Object.fromEntries(optionOrders),
      maxScore: test.totalMarks,
      attemptNumber: previousAttempts + 1,
      isLate: now > test.availableTill
    });
    
    // Initialize answers array
    attempt.answers = questionOrder.map(qId => ({
      questionId: qId,
      answer: null,
      isSkipped: true,
      timeSpentSeconds: 0
    }));
    
    // Add ghost answers if ghost mode enabled
    if (test.antiCheat.ghostMode && ghostQuestions.length > 0) {
      attempt.ghostAnswers = ghostQuestions.map(q => ({
        questionId: q._id,
        answer: null,
        isCorrect: false
      }));
    }
    
    await attempt.save();
    
    res.status(201).json({
      message: 'Test attempt started successfully',
      attemptId: attempt._id,
      attempt: {
        _id: attempt._id,
        attemptId: attempt.attemptId,
        startedAt: attempt.startedAt,
        duration: test.duration,
        maxScore: test.totalMarks,
        attemptNumber: attempt.attemptNumber,
        antiCheatSettings: {
          tabSwitch: test.antiCheat.tabSwitch,
          copyPaste: test.antiCheat.copyPaste,
          fullscreenLock: test.antiCheat.fullscreenLock,
          webcamProctoring: test.antiCheat.webcamProctoring
        }
      }
    });
  } catch (error) {
    logger.error('Error starting attempt:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get current attempt (resume test)
exports.getCurrentAttempt = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId)
      .populate('testId', '-questions -ghostQuestions');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify ownership
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to access this attempt' });
    }
    
    // Check if already submitted
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'This attempt has already been submitted' });
    }
    
    // Get questions in order (with answers hidden)
    const questions = await Question.find({
      _id: { $in: attempt.questionOrder }
    }).select('-correctAnswer -blanksAnswers -explanation');
    
    // Reorder questions according to attempt's questionOrder
    const orderedQuestions = attempt.questionOrder.map(qId => {
      const question = questions.find(q => q._id.toString() === qId.toString());
      
      // Apply option shuffle if exists
      if (question && (question.type === 'mcq' || question.type === 'msq')) {
        const optionOrder = attempt.optionOrders.get(qId.toString());
        if (optionOrder && question.options) {
          const shuffledOptions = {};
          optionOrder.forEach((key, index) => {
            shuffledOptions[String.fromCharCode(65 + index)] = question.options[key];
          });
          question.options = shuffledOptions;
        }
      }
      
      return question;
    });
    
    // Calculate time remaining
    const elapsed = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000);
    const totalTime = attempt.testId.duration * 60 + attempt.totalTimeExtended;
    const timeRemaining = Math.max(0, totalTime - elapsed);
    
    res.json({
      attempt: {
        _id: attempt._id,
        attemptId: attempt.attemptId,
        startedAt: attempt.startedAt,
        timeRemaining,
        totalTimeExtended: attempt.totalTimeExtended,
        answers: attempt.answers,
        tabSwitchCount: attempt.tabSwitchCount,
        fullscreenExitCount: attempt.fullscreenExitCount
      },
      test: {
        testName: attempt.testId.testName,
        description: attempt.testId.description,
        duration: attempt.testId.duration,
        totalMarks: attempt.testId.totalMarks,
        negativeMarking: attempt.testId.negativeMarking,
        antiCheat: attempt.testId.antiCheat
      },
      questions: orderedQuestions
    });
  } catch (error) {
    logger.error('Error fetching attempt:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Submit answer for a question
exports.submitAnswer = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { questionId, answer, timeSpent } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId);
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify ownership
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Check if already submitted
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'This attempt has already been submitted' });
    }
    
    // Find answer entry
    const answerEntry = attempt.answers.find(
      a => a.questionId.toString() === questionId
    );
    
    if (!answerEntry) {
      return res.status(404).json({ message: 'Question not found in this attempt' });
    }
    
    // Update answer
    answerEntry.answer = answer;
    answerEntry.isSkipped = !answer || (Array.isArray(answer) && answer[0].length === 0);
    answerEntry.timeSpentSeconds = timeSpent || answerEntry.timeSpentSeconds;
    answerEntry.answeredAt = new Date();
    answerEntry.lastModifiedAt = new Date();
    
    // Try auto-grading
    const question = await Question.findById(questionId);
    if (question) {
      const gradingResult = question.checkAnswer(answer);
      
      if (!gradingResult.requiresManualGrading) {
        answerEntry.isCorrect = gradingResult.isCorrect;
        answerEntry.marksAwarded = gradingResult.score;
        
        if (gradingResult.partialCredit) {
          answerEntry.partialCredit = gradingResult.partialCredit;
        }
      }
    }
    
    await attempt.save();
    
    res.json({
      message: 'Answer saved successfully',
      answer: answerEntry
    });
  } catch (error) {
    logger.error('Error submitting answer:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Submit ghost answer (for cheat detection)
exports.submitGhostAnswer = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { questionId, answer } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId);
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'Attempt already submitted' });
    }
    
    // Find ghost answer entry
    const ghostEntry = attempt.ghostAnswers.find(
      g => g.questionId.toString() === questionId
    );
    
    if (!ghostEntry) {
      return res.status(404).json({ message: 'Ghost question not found' });
    }
    
    // Check answer
    const question = await Question.findById(questionId);
    if (question) {
      const result = question.checkAnswer(answer);
      ghostEntry.answer = answer;
      ghostEntry.isCorrect = result.isCorrect || false;
    }
    
    await attempt.save();
    
    res.json({ message: 'Ghost answer recorded' });
  } catch (error) {
    logger.error('Error submitting ghost answer:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Log tab switch
exports.logTabSwitch = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { duration } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt || attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    attempt.logTabSwitch(duration);
    await attempt.save();
    
    // Check if auto-submit threshold reached
    const autoSubmitThreshold = typeof attempt.testId.antiCheat.autoSubmit === 'number'
      ? attempt.testId.antiCheat.autoSubmit : 5;
    if (attempt.testId.antiCheat.autoSubmit &&
        attempt.tabSwitchCount >= autoSubmitThreshold) {
      return res.json({ 
        message: 'Tab switch logged',
        forceSubmit: true,
        reason: 'Too many tab switches'
      });
    }
    
    res.json({ message: 'Tab switch logged', count: attempt.tabSwitchCount });
  } catch (error) {
    logger.error('Error logging tab switch:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Log fullscreen exit
exports.logFullscreenExit = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { duration } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt || attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    attempt.logFullscreenExit(duration);
    await attempt.save();
    
    res.json({ 
      message: 'Fullscreen exit logged', 
      count: attempt.fullscreenExitCount 
    });
  } catch (error) {
    logger.error('Error logging fullscreen exit:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Submit test (finalize)
exports.submitTest = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'Test already submitted' });
    }
    
    const test = attempt.testId;
    
    // Calculate time spent
    const timeSpent = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000);
    attempt.timeSpentSeconds = timeSpent;
    attempt.submittedAt = new Date();
    
    // Check if auto-submitted (time expired)
    const maxTime = test.duration * 60 + attempt.totalTimeExtended;
    if (timeSpent >= maxTime) {
      attempt.isAutoSubmitted = true;
    }
    
    // Calculate auto-graded score
    let autoScore = 0;
    let pendingManual = false;
    
    for (const answerEntry of attempt.answers) {
      if (answerEntry.marksAwarded !== undefined && answerEntry.marksAwarded !== null) {
        autoScore += answerEntry.marksAwarded;
      } else if (!answerEntry.isSkipped) {
        pendingManual = true;
      }
    }
    
    // Apply negative marking
    if (test.negativeMarking.enabled) {
      const wrongAnswers = attempt.answers.filter(a => 
        a.isCorrect === false && !a.isSkipped
      );
      
      const penalty = wrongAnswers.length * test.negativeMarking.penaltyPerWrong;
      autoScore = Math.max(0, autoScore - penalty);
      
      // Penalize unanswered if enabled
      if (test.negativeMarking.penalizeUnanswered) {
        const unanswered = attempt.answers.filter(a => a.isSkipped);
        const unansweredPenalty = unanswered.length * test.negativeMarking.penaltyPerWrong;
        autoScore = Math.max(0, autoScore - unansweredPenalty);
      }
    }
    
    attempt.autoScore = autoScore;
    attempt.isPendingManual = pendingManual;
    
    // Calculate total score (will be updated after manual grading)
    attempt.calculateTotalScore();
    
    // Calculate cheat score from ghost answers
    if (test.antiCheat.ghostMode && attempt.ghostAnswers.length > 0) {
      attempt.calculateCheatScore();
      
      // Send red alert if cheat detected
      if (attempt.cheatLevel === 'detected' || attempt.cheatLevel === 'high') {
        attempt.redAlertSent = true;
        attempt.redAlertReason = `High cheat score: ${attempt.cheatScore}%`;
        attempt.redAlertAt = new Date();
        
        // Add to test's red alerts
        test.redAlerts.push({
          studentId: attempt.studentId,
          attemptId: attempt._id,
          issue: attempt.redAlertReason,
          reportedAt: new Date()
        });
      }
    }
    
    // Check if first to submit
    const earlierSubmissions = await Attempt.countDocuments({
      testId: test._id,
      submittedAt: { $lt: attempt.submittedAt }
    });
    attempt.isFirstToSubmit = earlierSubmissions === 0;
    
    // Calculate rank among all attempts
    const higherScores = await Attempt.countDocuments({
      testId: test._id,
      totalScore: { $gt: attempt.totalScore },
      submittedAt: { $ne: null }
    });
    attempt.rank = higherScores + 1;
    
    // Calculate XP (will be awarded after manual grading if needed)
    const xpBreakdown = await attempt.calculateXP(test);
    attempt.xpBreakdown = xpBreakdown;
    attempt.xpAwarded = xpBreakdown.total;
    attempt.xpStatus = pendingManual ? 'pending' : 'awarded';
    
    // Award XP immediately if no manual grading needed
    if (!pendingManual) {
      const student = await User.findById(attempt.studentId);
      if (student) {
        student.xp = (student.xp || 0) + attempt.xpAwarded;
        await student.save();
        attempt.xpCollected = true;
      }
    }
    
    await attempt.save();
    await test.save();
    
    // Update test statistics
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

    // Check badges for test-related achievements (non-blocking)
    const { checkBadges } = require('./badgeController');
    checkBadges(attempt.studentId.toString()).catch(e => logger.error('Badge check error (test):', e));

    res.json({
      message: 'Test submitted successfully',
      result: {
        attemptId: attempt.attemptId,
        submittedAt: attempt.submittedAt,
        totalScore: attempt.totalScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        rank: attempt.rank,
        isPassed: attempt.isPassed,
        xpAwarded: attempt.xpAwarded,
        xpStatus: attempt.xpStatus,
        isPendingManual: attempt.isPendingManual,
        cheatLevel: attempt.cheatLevel,
        cheatScore: attempt.cheatScore
      }
    });
  } catch (error) {
    logger.error('Error submitting test:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Review test (view results)
exports.reviewTest = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    if (!attempt.submittedAt) {
      return res.status(400).json({ message: 'Test not yet submitted' });
    }
    
    const test = attempt.testId;
    
    // Check if answers should be revealed
    let revealAnswers = false;
    if (test.revealAnswers === 'immediate') {
      revealAnswers = true;
    } else if (test.revealAnswers === 'after_close') {
      revealAnswers = new Date() > test.availableTill;
    }
    
    // Get questions with answers
    const questions = await Question.find({
      _id: { $in: attempt.questionOrder }
    });
    
    // Build response
    const questionsWithAnswers = questions.map(question => {
      const studentAnswer = attempt.answers.find(
        a => a.questionId.toString() === question._id.toString()
      );
      
      const response = {
        _id: question._id,
        questionId: question.questionId,
        type: question.type,
        questionText: question.questionText,
        questionImageUrl: question.questionImageUrl,
        options: question.options,
        marks: question.marks,
        studentAnswer: studentAnswer?.answer,
        isCorrect: studentAnswer?.isCorrect,
        marksAwarded: studentAnswer?.marksAwarded,
        timeSpent: studentAnswer?.timeSpentSeconds,
        teacherFeedback: studentAnswer?.teacherFeedback
      };
      
      // Include correct answer and explanation if allowed
      if (revealAnswers) {
        response.correctAnswer = question.correctAnswer;
        response.explanation = question.explanation;
      }
      
      return response;
    });
    
    res.json({
      attempt: {
        attemptId: attempt.attemptId,
        submittedAt: attempt.submittedAt,
        timeSpentSeconds: attempt.timeSpentSeconds,
        totalScore: attempt.totalScore,
        autoScore: attempt.autoScore,
        manualScore: attempt.manualScore,
        maxScore: attempt.maxScore,
        scorePercent: attempt.scorePercent,
        rank: attempt.rank,
        isPassed: attempt.isPassed,
        xpAwarded: attempt.xpAwarded,
        xpBreakdown: attempt.xpBreakdown,
        isPendingManual: attempt.isPendingManual,
        cheatLevel: attempt.cheatLevel,
        gradedAt: attempt.gradedAt
      },
      questions: questionsWithAnswers,
      revealAnswers
    });
  } catch (error) {
    logger.error('Error reviewing test:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get student's attempts for a test
// Get all attempts for current student across all tests
exports.getAllMyAttempts = async (req, res) => {
  try {
    const userId = req.user.id;
    
    const attempts = await Attempt.find({
      studentId: userId,
      submittedAt: { $ne: null }
    })
    .populate('testId', 'testName')
    .sort({ submittedAt: -1 })
    .lean();
    
    const summary = attempts.map(attempt => ({
      _id: attempt._id,
      attemptId: attempt.attemptId,
      testTitle: attempt.testId?.testName || 'Unknown Test',
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      status: attempt.status,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      scorePercentage: attempt.scorePercent,
      xpEarned: attempt.xpAwarded || 0
    }));
    
    res.json({ attempts: summary });
  } catch (error) {
    logger.error('Get all my attempts error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getMyAttempts = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    const attempts = await Attempt.find({
      testId,
      studentId: userId
    }).sort({ startedAt: -1 });
    
    const summary = attempts.map(attempt => ({
      _id: attempt._id,
      attemptId: attempt.attemptId,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      status: attempt.status,
      totalScore: attempt.totalScore,
      maxScore: attempt.maxScore,
      scorePercent: attempt.scorePercent,
      rank: attempt.rank,
      isPassed: attempt.isPassed,
      xpAwarded: attempt.xpAwarded,
      isPendingManual: attempt.isPendingManual
    }));
    
    res.json({ attempts: summary });
  } catch (error) {
    logger.error('Error fetching attempts:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Upload webcam photo during test
exports.uploadWebcamPhoto = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { photoData } = req.body; // Base64 image data
    const userId = req.user.id;

    const attempt = await Attempt.findOne({ 
      _id: attemptId, 
      studentId: userId 
    });

    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }

    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'Test already submitted' });
    }

    // Store photo data (in production, upload to cloud storage like AWS S3)
    // For now, we'll store locally as base64 (not recommended for production)
    const fs = require('fs');
    const path = require('path');
    const uploadsDir = path.join(__dirname, '../../uploads/webcam');
    
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    // Generate filename with timestamp
    const timestamp = Date.now();
    const filename = `${attemptId}_${timestamp}.jpg`;
    const filepath = path.join(uploadsDir, filename);

    // Convert base64 to buffer and save
    const base64Data = photoData.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    fs.writeFileSync(filepath, buffer);

    // Store photo reference in attempt
    const photoUrl = `/uploads/webcam/${filename}`;
    
    if (!attempt.webcamPhotos) {
      attempt.webcamPhotos = [];
    }
    
    attempt.webcamPhotos.push({
      timestamp: new Date(),
      photoUrl
    });

    await attempt.save();

    res.json({ 
      message: 'Photo captured successfully',
      photoCount: attempt.webcamPhotos.length
    });

  } catch (error) {
    logger.error('Webcam photo upload error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ===================== DOWNLOAD COMPLETION CERTIFICATE =====================
exports.downloadCertificate = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;

    const attempt = await Attempt.findOne({ attemptId })
      .populate('testId', 'title subject passingScore')
      .populate('studentId', 'name qgxId');

    if (!attempt) return res.status(404).json({ message: 'Attempt not found' });
    if (attempt.studentId._id.toString() !== userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const passingScore = attempt.testId?.passingScore ?? 40;
    if ((attempt.scorePercent || 0) < passingScore) {
      return res.status(400).json({ message: 'Certificate is only available for passing attempts' });
    }

    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 60 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="certificate-${attemptId}.pdf"`);
    doc.pipe(res);

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const cx = pageWidth / 2;

    // Decorative border
    doc.rect(20, 20, pageWidth - 40, pageHeight - 40).lineWidth(3).strokeColor('#4F46E5').stroke();
    doc.rect(28, 28, pageWidth - 56, pageHeight - 56).lineWidth(1).strokeColor('#818CF8').stroke();

    // Title
    doc.moveDown(0.5);
    doc.fontSize(36).font('Helvetica-Bold').fillColor('#4F46E5')
      .text('Certificate of Achievement', { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(14).font('Helvetica').fillColor('#6B7280')
      .text('QGX Learning Management System', { align: 'center' });
    doc.moveDown(0.5);

    // Divider
    doc.moveTo(cx - 150, doc.y).lineTo(cx + 150, doc.y).lineWidth(1).strokeColor('#4F46E5').stroke();
    doc.moveDown(0.8);

    // Body
    doc.fontSize(13).font('Helvetica').fillColor('#374151')
      .text('This is to certify that', { align: 'center' });
    doc.moveDown(0.4);

    const studentName = attempt.studentId?.fullName || attempt.studentName || 'Student';
    doc.fontSize(28).font('Helvetica-Bold').fillColor('#1E1B4B')
      .text(studentName, { align: 'center' });
    doc.moveDown(0.4);

    doc.fontSize(13).font('Helvetica').fillColor('#374151')
      .text('has successfully completed the assessment', { align: 'center' });
    doc.moveDown(0.4);

    const testTitle = attempt.testId?.testName || 'Assessment';
    doc.fontSize(20).font('Helvetica-Bold').fillColor('#4F46E5')
      .text(`"${testTitle}"`, { align: 'center' });
    doc.moveDown(0.5);

    const scorePercent = Math.round(attempt.scorePercent || 0);
    const totalScore = attempt.totalScore || 0;
    const maxScore = attempt.maxScore || 0;
    doc.fontSize(13).font('Helvetica').fillColor('#374151')
      .text(`Score: ${totalScore} / ${maxScore}  (${scorePercent}%)`, { align: 'center' });
    doc.moveDown(0.4);

    const submittedDate = attempt.submittedAt
      ? new Date(attempt.submittedAt).toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' })
      : new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
    doc.fontSize(12).font('Helvetica').fillColor('#6B7280')
      .text(`Date of Completion: ${submittedDate}`, { align: 'center' });
    doc.moveDown(0.3);

    const studentQgxId = attempt.studentId?.qgxId || attempt.studentQgxId || '';
    if (studentQgxId) {
      doc.fontSize(10).fillColor('#9CA3AF').text(`Student ID: ${studentQgxId}  |  Certificate Ref: ${attemptId}`, { align: 'center' });
    }
    doc.moveDown(0.6);

    // Bottom divider
    doc.moveTo(cx - 150, doc.y).lineTo(cx + 150, doc.y).lineWidth(1).strokeColor('#4F46E5').stroke();
    doc.moveDown(0.6);

    doc.fontSize(10).font('Helvetica-Oblique').fillColor('#9CA3AF')
      .text('This certificate is generated electronically by QGX LMS and is valid without a signature.', { align: 'center' });

    doc.end();
  } catch (error) {
    logger.error('Certificate generation error:', error);
    if (!res.headersSent) res.status(500).json({ message: 'Failed to generate certificate', error: error.message });
  }
};

module.exports = exports;
