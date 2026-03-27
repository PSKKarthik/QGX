const Question = require('../models/Question');
const logger = require('../config/logger');
const Test = require('../models/Test');
const mongoose = require('mongoose');

// Helper function to find test by ID (supports both ObjectId and custom IDs)
const findTestById = async (id) => {
  let query = { isDeleted: false };
  
  if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
    query.$or = [{ _id: id }, { testId: id }];
  } else {
    query.testId = id;
  }
  
  return await Test.findOne(query);
};

// Generate unique question ID (Q-001, Q-002, etc.)
const generateQuestionId = async (testId) => {
  const test = await findTestById(testId);
  if (!test) throw new Error('Test not found');
  
  // Find the highest existing question number for this test
  const lastQuestion = await Question.findOne({ testId: test._id })
    .sort({ questionId: -1 })
    .select('questionId')
    .lean();
  
  let nextNumber = 1;
  if (lastQuestion && lastQuestion.questionId) {
    // Extract number from "Q-001" format
    const match = lastQuestion.questionId.match(/Q-(\d+)/);
    if (match) {
      nextNumber = parseInt(match[1]) + 1;
    }
  }
  
  const questionNumber = String(nextNumber).padStart(3, '0');
  return `Q-${questionNumber}`;
};

// Add question to test
exports.addQuestion = async (req, res) => {
  let questionData = null;
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    // Verify test exists and user is the owner
    const test = await findTestById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to modify this test' });
    }
    
    // Prevent editing active tests with attempts
    if (test.status === 'active') {
      const Attempt = require('../models/Attempt');
      const attemptCount = await Attempt.countDocuments({ testId: test._id });
      if (attemptCount > 0) {
        return res.status(400).json({ 
          message: 'Cannot add questions to an active test with existing attempts' 
        });
      }
    }
    
    // Generate question ID
    const questionId = await generateQuestionId(testId);
    
    // Get the highest order number for sequencing
    const lastQuestion = await Question.findOne({ testId: test._id }).sort({ order: -1 });
    const order = lastQuestion ? lastQuestion.order + 1 : 1;
    
    // Create question with provided data
    questionData = {
      questionId,
      testId: test._id,
      type: req.body.type,
      questionText: req.body.questionText,
      questionImageUrl: req.body.questionImageUrl,
      marks: req.body.marks || 1,
      difficulty: req.body.difficulty || 'medium',
      order,
      timer: req.body.timer, // per-question timer in seconds
      isGhost: req.body.isGhost || false,
      explanation: req.body.explanation,
      aiGenerated: req.body.aiGenerated || false,
      aiModel: req.body.aiModel
    };
    
    // Type-specific fields
    if (req.body.type === 'mcq' || req.body.type === 'msq') {
      questionData.options = req.body.options; // Array of option strings
      questionData.correctAnswer = req.body.correctAnswer;
      
      // MSQ partial marking
      if (req.body.type === 'msq' && req.body.partialMarking) {
        questionData.partialMarking = req.body.partialMarking;
      }
    } else if (req.body.type === 'tf') {
      questionData.correctAnswer = req.body.correctAnswer; // boolean
    } else if (req.body.type === 'blanks') {
      // Frontend sends acceptableAnswers array and caseSensitive boolean
      const acceptableAnswers = req.body.acceptableAnswers || req.body.acceptedAnswers || [];
      questionData.blanksAnswers = req.body.blanksAnswers || [{ 
        blankIndex: 0,
        acceptedAnswers: acceptableAnswers,
        caseSensitive: req.body.caseSensitive || false 
      }];
      questionData.correctAnswer = acceptableAnswers;
    } else if (req.body.type === 'code') {
      // Frontend sends language and sampleSolution
      questionData.codingDetails = req.body.codingDetails || {
        language: req.body.language || 'javascript',
        sampleSolution: req.body.sampleSolution || '',
        testCases: req.body.testCases || []
      };
    } else if (req.body.type === 'short' || req.body.type === 'long') {
      // Short/long answer questions
      questionData.sampleAnswer = req.body.sampleAnswer;
      questionData.maxLength = req.body.maxLength;
    } else if (req.body.type === 'image') {
      // Image upload questions
      questionData.expectedAnswer = req.body.expectedAnswer;
      questionData.maxFileSize = req.body.maxFileSize || 5; // MB
    }
    
    // Add createdBy field
    questionData.createdBy = userId;
    
    const question = new Question(questionData);
    await question.save();
    
    // Add question to test's questions array
    if (questionData.isGhost) {
      test.ghostQuestions.push(question._id);
    } else {
      test.questions.push(question._id);
    }
    await test.save();
    
    res.status(201).json({
      message: 'Question added successfully',
      question
    });
  } catch (error) {
    logger.error('Error adding question:', error);
    logger.error('Question data:', JSON.stringify(questionData, null, 2));
    logger.error('Stack trace:', error.stack);
    
    // Send more detailed error for debugging
    res.status(500).json({ 
      message: 'Server error', 
      error: error.message,
      details: error.name === 'ValidationError' ? error.errors : undefined
    });
  }
};

// Get single question by ID
exports.getQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;
    
    const question = await Question.findById(id).populate('testId', 'testName teacherId');
    
    if (!question) {
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Authorization: only test owner can view
    if (userRole === 'teacher' && question.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to view this question' });
    }
    
    res.json(question);
  } catch (error) {
    logger.error('Error fetching question:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get all questions for a test
exports.getTestQuestions = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;
    
    // Verify test exists
    const test = await findTestById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    // Authorization
    if (userRole === 'teacher' && test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to view these questions' });
    }
    
    // Fetch all questions (regular + ghost)
    const questions = await Question.find({ testId: test._id }).sort({ order: 1 });
    
    res.json({
      regular: questions.filter(q => !q.isGhost),
      ghost: questions.filter(q => q.isGhost),
      total: questions.length
    });
  } catch (error) {
    logger.error('Error fetching test questions:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Update question
exports.updateQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    
    const question = await Question.findById(id).populate('testId');
    
    if (!question) {
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Verify ownership
    if (question.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to modify this question' });
    }
    
    // Prevent editing if test is active with attempts
    if (question.testId.status === 'active') {
      const Attempt = require('../models/Attempt');
      const attemptCount = await Attempt.countDocuments({ testId: question.testId._id });
      if (attemptCount > 0) {
        return res.status(400).json({ 
          message: 'Cannot edit questions in an active test with existing attempts' 
        });
      }
    }
    
    // Update allowed fields
    const allowedFields = [
      'questionText', 'questionImageUrl', 'options', 'correctAnswer',
      'blanksAnswers', 'codingDetails', 'marks', 'difficulty', 'timer',
      'explanation', 'partialMarking'
    ];
    
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        question[field] = req.body[field];
      }
    });
    
    await question.save();
    
    res.json({
      message: 'Question updated successfully',
      question
    });
  } catch (error) {
    logger.error('Error updating question:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Delete question
exports.deleteQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    
    const question = await Question.findById(id).populate('testId');
    
    if (!question) {
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Verify ownership
    if (question.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to delete this question' });
    }
    
    // Prevent deletion if test is active with attempts
    if (question.testId.status === 'active') {
      const Attempt = require('../models/Attempt');
      const attemptCount = await Attempt.countDocuments({ testId: question.testId._id });
      if (attemptCount > 0) {
        return res.status(400).json({ 
          message: 'Cannot delete questions from an active test with existing attempts' 
        });
      }
    }
    
    const testId = question.testId._id;
    const questionObjectId = question._id;
    const isGhost = question.isGhost;
    
    // Remove from test's questions array
    const test = await findTestById(testId);
    if (isGhost) {
      test.ghostQuestions = test.ghostQuestions.filter(
        qId => qId.toString() !== questionObjectId.toString()
      );
    } else {
      test.questions = test.questions.filter(
        qId => qId.toString() !== questionObjectId.toString()
      );
    }
    await test.save();
    
    // Delete question
    await Question.findByIdAndDelete(id);
    
    // Reorder remaining questions
    const remainingQuestions = await Question.find({ testId, isGhost }).sort({ order: 1 });
    for (let i = 0; i < remainingQuestions.length; i++) {
      remainingQuestions[i].order = i + 1;
      await remainingQuestions[i].save();
    }
    
    res.json({ message: 'Question deleted successfully' });
  } catch (error) {
    logger.error('Error deleting question:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Reorder questions
exports.reorderQuestions = async (req, res) => {
  try {
    const { testId } = req.params;
    const { questionIds } = req.body; // Array of question IDs in new order
    const userId = req.user.id;
    
    if (!Array.isArray(questionIds)) {
      return res.status(400).json({ message: 'questionIds must be an array' });
    }
    
    // Verify test ownership
    const test = await findTestById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to modify this test' });
    }
    
    // Update order for each question
    for (let i = 0; i < questionIds.length; i++) {
      await Question.findByIdAndUpdate(questionIds[i], { order: i + 1 });
    }
    
    res.json({ message: 'Questions reordered successfully' });
  } catch (error) {
    logger.error('Error reordering questions:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Duplicate question
exports.duplicateQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    
    const originalQuestion = await Question.findById(id).populate('testId');
    
    if (!originalQuestion) {
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Verify ownership
    if (originalQuestion.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to duplicate this question' });
    }
    
    // Generate new question ID
    const questionId = await generateQuestionId(originalQuestion.testId._id);
    
    // Get highest order
    const lastQuestion = await Question.findOne({ 
      testId: originalQuestion.testId._id,
      isGhost: originalQuestion.isGhost 
    }).sort({ order: -1 });
    const order = lastQuestion ? lastQuestion.order + 1 : 1;
    
    // Create duplicate
    const duplicateData = originalQuestion.toObject();
    delete duplicateData._id;
    delete duplicateData.createdAt;
    delete duplicateData.updatedAt;
    delete duplicateData.stats;
    
    duplicateData.questionId = questionId;
    duplicateData.order = order;
    duplicateData.questionText = duplicateData.questionText + ' (Copy)';
    
    const duplicate = new Question(duplicateData);
    await duplicate.save();
    
    // Add to test's questions array
    const test = await findTestById(originalQuestion.testId._id);
    if (duplicate.isGhost) {
      test.ghostQuestions.push(duplicate._id);
    } else {
      test.questions.push(duplicate._id);
    }
    await test.save();
    
    res.status(201).json({
      message: 'Question duplicated successfully',
      question: duplicate
    });
  } catch (error) {
    logger.error('Error duplicating question:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Bulk add questions (for AI generation)
exports.bulkAddQuestions = async (req, res) => {
  try {
    const { testId } = req.params;
    const { questions } = req.body; // Array of question objects
    const userId = req.user.id;
    
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ message: 'Questions array is required' });
    }
    
    // Verify test ownership
    const test = await findTestById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized to modify this test' });
    }
    
    // Prevent editing active tests with attempts
    if (test.status === 'active') {
      const Attempt = require('../models/Attempt');
      const attemptCount = await Attempt.countDocuments({ testId: test._id });
      if (attemptCount > 0) {
        return res.status(400).json({ 
          message: 'Cannot add questions to an active test with existing attempts' 
        });
      }
    }
    
    // Get starting order
    const lastQuestion = await Question.findOne({ testId: test._id }).sort({ order: -1 });
    let order = lastQuestion ? lastQuestion.order + 1 : 1;
    
    const createdQuestions = [];
    
    for (const qData of questions) {
      const questionId = await generateQuestionId(testId);
      
      const question = new Question({
        questionId,
        testId: test._id,
        type: qData.type,
        questionText: qData.questionText,
        questionImageUrl: qData.questionImageUrl,
        options: qData.options,
        correctAnswer: qData.correctAnswer,
        blanksAnswers: qData.blanksAnswers,
        codingDetails: qData.codingDetails,
        marks: qData.marks || 1,
        difficulty: qData.difficulty || 'medium',
        timer: qData.timer,
        order: order++,
        isGhost: qData.isGhost || false,
        explanation: qData.explanation,
        aiGenerated: qData.aiGenerated || false,
        aiModel: qData.aiModel,
        partialMarking: qData.partialMarking
      });
      
      await question.save();
      createdQuestions.push(question);
      
      // Add to test's questions array
      if (question.isGhost) {
        test.ghostQuestions.push(question._id);
      } else {
        test.questions.push(question._id);
      }
    }
    
    await test.save();
    
    res.status(201).json({
      message: `${createdQuestions.length} questions added successfully`,
      questions: createdQuestions
    });
  } catch (error) {
    logger.error('Error bulk adding questions:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
