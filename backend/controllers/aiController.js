const Groq = require('groq-sdk');
const logger = require('../config/logger');
const Test = require('../models/Test');
const Question = require('../models/Question');

// Initialize Groq client
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

/**
 * Generate questions from text content using Groq AI
 * POST /api/ai/generate-from-text
 */
exports.generateFromText = async (req, res) => {
  try {
    const { 
      testId, 
      content, 
      count = 5, 
      questionTypes = ['mcq', 'msq', 'tf', 'short'],
      difficulty = 'medium',
      language = 'en'
    } = req.body;

    // Validate inputs
    if (!testId || !content) {
      return res.status(400).json({ 
        message: 'testId and content are required' 
      });
    }

    if (content.length < 50) {
      return res.status(400).json({ 
        message: 'Content too short. Provide at least 50 characters.' 
      });
    }

    // Verify test ownership
    const test = await Test.findOne({ 
      testId, 
      createdBy: req.user.qgxId 
    });

    if (!test) {
      return res.status(404).json({ 
        message: 'Test not found or unauthorized' 
      });
    }

    // Build the AI prompt
    const prompt = buildPrompt(content, count, questionTypes, difficulty, language);

    // Call Groq API
    const completion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are an expert educational content creator. Generate high-quality quiz questions in valid JSON format. Always return a JSON array of questions.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.7,
      max_tokens: 4096,
      response_format: { type: 'json_object' }
    });

    // Parse AI response
    const aiResponse = JSON.parse(completion.choices[0].message.content);
    const generatedQuestions = aiResponse.questions || [];

    if (generatedQuestions.length === 0) {
      return res.status(500).json({ 
        message: 'AI failed to generate questions. Try again.' 
      });
    }

    // Save questions to database
    const savedQuestions = [];
    for (const q of generatedQuestions) {
      const questionData = {
        testId,
        type: q.type,
        questionText: q.question,
        marks: q.marks || calculateDefaultMarks(q.type, difficulty),
        difficulty: difficulty,
        aiGenerated: true,
        aiMetadata: {
          model: 'llama-3.3-70b',
          generatedAt: new Date(),
          sourceContent: content.substring(0, 200) // Store first 200 chars
        }
      };

      // Type-specific fields
      if (q.type === 'mcq') {
        questionData.options = q.options;
        questionData.correctAnswer = q.correctAnswer;
      } else if (q.type === 'msq') {
        questionData.options = q.options;
        questionData.correctAnswer = q.correctAnswer; // Array of indices
        questionData.partialMarking = true;
      } else if (q.type === 'tf') {
        questionData.options = ['True', 'False'];
        questionData.correctAnswer = q.correctAnswer; // 0 or 1
      } else if (q.type === 'blanks') {
        questionData.correctAnswer = q.correctAnswer; // Array of answers
      } else if (q.type === 'short' || q.type === 'long') {
        questionData.correctAnswer = q.sampleAnswer || '';
      }

      // Add explanation if provided
      if (q.explanation) {
        questionData.explanation = q.explanation;
      }

      const question = new Question(questionData);
      await question.save();
      savedQuestions.push(question);

      // Update test's question count
      test.questionCount = (test.questionCount || 0) + 1;
    }

    await test.save();

    res.status(201).json({
      message: `Successfully generated ${savedQuestions.length} questions`,
      questions: savedQuestions,
      tokensUsed: completion.usage.total_tokens
    });

  } catch (error) {
    logger.error('AI Generation Error:', error);
    res.status(500).json({ 
      message: 'Failed to generate questions', 
      error: error.message 
    });
  }
};

/**
 * Generate questions from topic/keywords
 * POST /api/ai/generate-from-topic
 */
exports.generateFromTopic = async (req, res) => {
  try {
    const { 
      testId, 
      topic, 
      keywords = [],
      count = 5, 
      questionTypes = ['mcq', 'msq', 'tf', 'short'],
      difficulty = 'medium',
      language = 'en'
    } = req.body;

    if (!testId || !topic) {
      return res.status(400).json({ 
        message: 'testId and topic are required' 
      });
    }

    // Verify test ownership
    const test = await Test.findOne({ 
      testId, 
      createdBy: req.user.qgxId 
    });

    if (!test) {
      return res.status(404).json({ 
        message: 'Test not found or unauthorized' 
      });
    }

    // Build topic-based prompt
    const keywordText = keywords.length > 0 
      ? `Focus on these keywords: ${keywords.join(', ')}.` 
      : '';

    const prompt = `Generate ${count} quiz questions about "${topic}". ${keywordText}

Question types to use: ${questionTypes.join(', ')}
Difficulty level: ${difficulty}
Language: ${language}

Return a JSON object with this structure:
{
  "questions": [
    {
      "type": "mcq|msq|tf|blanks|short",
      "question": "Question text",
      "options": ["A", "B", "C", "D"] (for mcq/msq/tf),
      "correctAnswer": 0 (index for mcq/tf) or [0,2] (array for msq) or ["answer"] (for blanks) or "text" (for short),
      "explanation": "Why this answer is correct",
      "marks": 2
    }
  ]
}

Requirements:
- Include variety in question types
- Make questions clear and unambiguous
- Provide detailed explanations
- Ensure correct answers are accurate`;

    // Call Groq API
    const completion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are an expert educational content creator specializing in creating quiz questions on various topics. Generate high-quality questions in valid JSON format.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.8,
      max_tokens: 4096,
      response_format: { type: 'json_object' }
    });

    // Parse and save questions (same logic as generateFromText)
    const aiResponse = JSON.parse(completion.choices[0].message.content);
    const generatedQuestions = aiResponse.questions || [];

    if (generatedQuestions.length === 0) {
      return res.status(500).json({ 
        message: 'AI failed to generate questions. Try again.' 
      });
    }

    const savedQuestions = [];
    for (const q of generatedQuestions) {
      const questionData = {
        testId,
        type: q.type,
        questionText: q.question,
        marks: q.marks || calculateDefaultMarks(q.type, difficulty),
        difficulty: difficulty,
        aiGenerated: true,
        aiMetadata: {
          model: 'llama-3.3-70b',
          generatedAt: new Date(),
          topic: topic,
          keywords: keywords
        }
      };

      // Type-specific fields
      if (q.type === 'mcq') {
        questionData.options = q.options;
        questionData.correctAnswer = q.correctAnswer;
      } else if (q.type === 'msq') {
        questionData.options = q.options;
        questionData.correctAnswer = q.correctAnswer;
        questionData.partialMarking = true;
      } else if (q.type === 'tf') {
        questionData.options = ['True', 'False'];
        questionData.correctAnswer = q.correctAnswer;
      } else if (q.type === 'blanks') {
        questionData.correctAnswer = q.correctAnswer;
      } else if (q.type === 'short' || q.type === 'long') {
        questionData.correctAnswer = q.sampleAnswer || q.correctAnswer || '';
      }

      if (q.explanation) {
        questionData.explanation = q.explanation;
      }

      const question = new Question(questionData);
      await question.save();
      savedQuestions.push(question);

      test.questionCount = (test.questionCount || 0) + 1;
    }

    await test.save();

    res.status(201).json({
      message: `Successfully generated ${savedQuestions.length} questions on "${topic}"`,
      questions: savedQuestions,
      tokensUsed: completion.usage.total_tokens
    });

  } catch (error) {
    logger.error('AI Generation Error:', error);
    res.status(500).json({ 
      message: 'Failed to generate questions', 
      error: error.message 
    });
  }
};

/**
 * Generate ghost questions (trap/cheat detection questions)
 * POST /api/ai/generate-ghost-questions
 */
exports.generateGhostQuestions = async (req, res) => {
  try {
    const { 
      testId, 
      basedOnExistingQuestions = true,
      count = 3,
      ghostPercentage = 50 // How "fake" the questions should be (0-100)
    } = req.body;

    if (!testId) {
      return res.status(400).json({ 
        message: 'testId is required' 
      });
    }

    // Verify test ownership
    const test = await Test.findOne({ 
      testId, 
      createdBy: req.user.qgxId 
    });

    if (!test) {
      return res.status(404).json({ 
        message: 'Test not found or unauthorized' 
      });
    }

    let contextQuestions = [];
    if (basedOnExistingQuestions) {
      // Get existing questions for context
      contextQuestions = await Question.find({ 
        testId, 
        isGhost: false 
      }).limit(5);

      if (contextQuestions.length === 0) {
        return res.status(400).json({ 
          message: 'No existing questions found. Add regular questions first or set basedOnExistingQuestions=false' 
        });
      }
    }

    // Build ghost question prompt
    const contextText = contextQuestions.length > 0
      ? `Base the ghost questions on these real questions:\n${contextQuestions.map((q, i) => `${i+1}. ${q.questionText}`).join('\n')}`
      : `Create ghost questions for a test on: ${test.title}`;

    const prompt = `Generate ${count} GHOST/TRAP questions for cheat detection. These questions should look real but be designed to catch cheaters.

${contextText}

Ghost percentage: ${ghostPercentage}% (0=subtle, 100=obvious)

Create questions that:
- Look similar to real questions but have subtle tricks
- Test non-existent concepts or made-up terms
- Have plausible but incorrect options
- Are designed to catch students copying answers

Return JSON:
{
  "questions": [
    {
      "type": "mcq",
      "question": "Question text with trap",
      "options": ["A", "B", "C", "D"],
      "correctAnswer": 0,
      "trapExplanation": "Why this catches cheaters",
      "marks": 2
    }
  ]
}`;

    const completion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are an expert at creating trap questions to detect cheating. Generate clever ghost questions that look real but catch dishonest students.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.9,
      max_tokens: 3072,
      response_format: { type: 'json_object' }
    });

    const aiResponse = JSON.parse(completion.choices[0].message.content);
    const generatedQuestions = aiResponse.questions || [];

    const savedQuestions = [];
    for (const q of generatedQuestions) {
      const questionData = {
        testId,
        type: q.type || 'mcq',
        questionText: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        marks: q.marks || 2,
        isGhost: true,
        ghostMetadata: {
          trapExplanation: q.trapExplanation,
          ghostPercentage: ghostPercentage,
          generatedAt: new Date()
        },
        aiGenerated: true,
        aiMetadata: {
          model: 'llama-3.3-70b',
          purpose: 'cheat-detection'
        }
      };

      const question = new Question(questionData);
      await question.save();
      savedQuestions.push(question);

      // Add to test's ghost questions array
      test.ghostQuestions.push(question._id);
    }

    // Update ghost questions percentage in test
    const totalQuestions = (test.questionCount || 0) + savedQuestions.length;
    test.ghostQuestionsPercentage = Math.round((test.ghostQuestions.length / totalQuestions) * 100);
    
    await test.save();

    res.status(201).json({
      message: `Successfully generated ${savedQuestions.length} ghost questions`,
      questions: savedQuestions,
      ghostPercentage: test.ghostQuestionsPercentage,
      tokensUsed: completion.usage.total_tokens
    });

  } catch (error) {
    logger.error('Ghost Question Generation Error:', error);
    res.status(500).json({ 
      message: 'Failed to generate ghost questions', 
      error: error.message 
    });
  }
};

/**
 * Improve/refine existing question using AI
 * POST /api/ai/improve-question
 */
exports.improveQuestion = async (req, res) => {
  try {
    const { questionId, improvementType = 'clarity' } = req.body;

    if (!questionId) {
      return res.status(400).json({ 
        message: 'questionId is required' 
      });
    }

    const question = await Question.findById(questionId);
    if (!question) {
      return res.status(404).json({ 
        message: 'Question not found' 
      });
    }

    // Verify test ownership
    const test = await Test.findOne({ 
      testId: question.testId, 
      createdBy: req.user.qgxId 
    });

    if (!test) {
      return res.status(403).json({ 
        message: 'Unauthorized' 
      });
    }

    const improvementPrompts = {
      clarity: 'Make this question clearer and easier to understand',
      difficulty: 'Increase the difficulty of this question',
      options: 'Improve the answer options to be more challenging',
      explanation: 'Add a detailed explanation for the correct answer'
    };

    const prompt = `${improvementPrompts[improvementType] || improvementPrompts.clarity}:

Current Question:
Type: ${question.type}
Question: ${question.questionText}
${question.options ? `Options: ${JSON.stringify(question.options)}` : ''}
${question.correctAnswer ? `Correct Answer: ${JSON.stringify(question.correctAnswer)}` : ''}

Return improved version in JSON:
{
  "question": "Improved question text",
  "options": ["A", "B", "C", "D"] (if applicable),
  "correctAnswer": 0 or [0,1] or "text",
  "explanation": "Detailed explanation",
  "improvementNotes": "What was improved"
}`;

    const completion = await groq.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: 'You are an expert educational content editor. Improve quiz questions while maintaining their core intent.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.6,
      max_tokens: 2048,
      response_format: { type: 'json_object' }
    });

    const improved = JSON.parse(completion.choices[0].message.content);

    // Update question with improvements
    question.questionText = improved.question || question.questionText;
    if (improved.options) question.options = improved.options;
    if (improved.correctAnswer !== undefined) question.correctAnswer = improved.correctAnswer;
    if (improved.explanation) question.explanation = improved.explanation;
    
    question.aiGenerated = true;
    question.aiMetadata = {
      ...question.aiMetadata,
      improvedAt: new Date(),
      improvementType: improvementType,
      improvementNotes: improved.improvementNotes
    };

    await question.save();

    res.json({
      message: 'Question improved successfully',
      question: question,
      improvementNotes: improved.improvementNotes,
      tokensUsed: completion.usage.total_tokens
    });

  } catch (error) {
    logger.error('Question Improvement Error:', error);
    res.status(500).json({ 
      message: 'Failed to improve question', 
      error: error.message 
    });
  }
};

/**
 * Get AI generation statistics
 * GET /api/ai/stats
 */
exports.getAIStats = async (req, res) => {
  try {
    const teacherId = req.user.qgxId;

    // Get all tests by this teacher
    const tests = await Test.find({ createdBy: teacherId });
    const testIds = tests.map(t => t.testId);

    // Count AI-generated questions
    const totalAIQuestions = await Question.countDocuments({
      testId: { $in: testIds },
      aiGenerated: true
    });

    const totalQuestions = await Question.countDocuments({
      testId: { $in: testIds }
    });

    const ghostQuestions = await Question.countDocuments({
      testId: { $in: testIds },
      isGhost: true
    });

    // Get breakdown by type
    const questionsByType = await Question.aggregate([
      { 
        $match: { 
          testId: { $in: testIds },
          aiGenerated: true 
        } 
      },
      { 
        $group: { 
          _id: '$type', 
          count: { $sum: 1 } 
        } 
      }
    ]);

    res.json({
      totalTests: tests.length,
      totalQuestions: totalQuestions,
      aiGeneratedQuestions: totalAIQuestions,
      ghostQuestions: ghostQuestions,
      aiPercentage: totalQuestions > 0 ? Math.round((totalAIQuestions / totalQuestions) * 100) : 0,
      questionsByType: questionsByType
    });

  } catch (error) {
    logger.error('AI Stats Error:', error);
    res.status(500).json({ 
      message: 'Failed to fetch AI stats', 
      error: error.message 
    });
  }
};

// ========== STUDENT ENDPOINTS ==========

/**
 * Explain why a student got a question wrong using AI
 * POST /api/ai/explain-answer
 * Accessible by any authenticated user (student or teacher)
 */
exports.explainAnswer = async (req, res) => {
  try {
    const { questionId } = req.body;
    if (!questionId) return res.status(400).json({ message: 'questionId is required' });

    const question = await Question.findById(questionId);
    if (!question) return res.status(404).json({ message: 'Question not found' });

    // Format correct answer for display
    let correctAnswerText = '';
    if ((question.type === 'mcq' || question.type === 'tf') && question.options) {
      const idx = question.correctAnswer;
      correctAnswerText = `Option ${String.fromCharCode(65 + idx)}: ${question.options[idx]}`;
    } else if (question.type === 'msq' && question.options) {
      correctAnswerText = question.correctAnswer.map(i => question.options[i]).join(', ');
    } else {
      correctAnswerText = String(question.correctAnswer || '');
    }

    const prompt = `A student answered a quiz question incorrectly. Explain why the correct answer is right in a clear, educational way.

Question: ${question.questionText}
Question Type: ${question.type}
Correct Answer: ${correctAnswerText}
${question.explanation ? `Official Explanation: ${question.explanation}` : ''}

Provide a concise, helpful explanation (2-3 sentences) and one practical study tip.

Return ONLY a JSON object:
{
  "explanation": "Clear explanation of why the correct answer is right",
  "tip": "One practical study tip to remember this concept",
  "correctAnswerSummary": "Brief one-line summary of the correct answer"
}`;

    const completion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: 'You are a helpful educational tutor. Explain quiz answers clearly and encouragingly. Return only valid JSON.' },
        { role: 'user', content: prompt }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.5,
      max_tokens: 512,
      response_format: { type: 'json_object' }
    });

    const result = JSON.parse(completion.choices[0].message.content);
    res.json({
      explanation: result.explanation || 'No explanation available.',
      tip: result.tip || '',
      correctAnswerSummary: result.correctAnswerSummary || correctAnswerText
    });

  } catch (error) {
    logger.error('Explain Answer Error:', error);
    res.status(500).json({ message: 'Failed to generate explanation', error: error.message });
  }
};

// ========== HELPER FUNCTIONS ==========

function buildPrompt(content, count, questionTypes, difficulty, language) {
  return `Generate ${count} quiz questions from the following content:

"""
${content}
"""

Question types to use: ${questionTypes.join(', ')}
Difficulty level: ${difficulty}
Language: ${language}

Return a JSON object with this exact structure:
{
  "questions": [
    {
      "type": "mcq|msq|tf|blanks|short",
      "question": "The question text",
      "options": ["Option A", "Option B", "Option C", "Option D"] (for mcq/msq/tf only),
      "correctAnswer": 0 (for mcq/tf) or [0, 2] (for msq) or ["word1", "word2"] (for blanks) or "sample answer text" (for short),
      "explanation": "Why this is the correct answer",
      "marks": 2
    }
  ]
}

Important rules:
- For MCQ: correctAnswer is the index (0-3) of the correct option
- For MSQ: correctAnswer is an array of indices of all correct options
- For True/False: options are ["True", "False"], correctAnswer is 0 or 1
- For Fill in the Blanks: correctAnswer is an array of acceptable answers
- For Short Answer: correctAnswer is a sample answer string
- Make questions clear, specific, and based on the content
- Ensure all correct answers are accurate
- Provide detailed explanations`;
}

function calculateDefaultMarks(type, difficulty) {
  const baseMarks = {
    mcq: 1,
    msq: 2,
    tf: 1,
    blanks: 2,
    short: 3,
    long: 5,
    code: 5,
    image: 3
  };

  const difficultyMultiplier = {
    easy: 1,
    medium: 1.5,
    hard: 2
  };

  return Math.round(baseMarks[type] * (difficultyMultiplier[difficulty] || 1));
}

module.exports = exports;
