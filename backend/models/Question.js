const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  questionId: {
    type: String,
    required: true
  },
  testId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Test',
    required: true
  },
  
  // Question Type
  type: {
    type: String,
    enum: ['mcq', 'msq', 'blanks', 'tf', 'short', 'long', 'code', 'image'],
    required: true
  },
  
  // Question Content
  questionText: {
    type: String,
    required: true
  },
  questionImageUrl: {
    type: String,
    default: ''
  },
  
  // MCQ/MSQ Options (stored as array for flexibility)
  options: [String],
  
  // Correct Answers
  correctAnswer: mongoose.Schema.Types.Mixed, // Number for MCQ index, Array of Numbers for MSQ indices, Boolean for TF, Array for blanks
  
  // Fill in the Blanks
  blanksAnswers: [{
    blankIndex: Number,
    acceptedAnswers: [String], // Multiple acceptable answers per blank
    caseSensitive: { type: Boolean, default: false }
  }],
  
  // Coding Question
  codingDetails: {
    language: String, // 'python', 'java', 'cpp', 'javascript'
    starterCode: String,
    expectedOutput: String,
    testCases: [{
      input: String,
      expectedOutput: String,
      isHidden: Boolean
    }]
  },
  
  // Short/Long Answer Questions
  sampleAnswer: {
    type: String,
    default: ''
  },
  maxLength: {
    type: Number,
    default: null // Character limit
  },
  
  // Image Upload Questions
  expectedAnswer: {
    type: String,
    default: ''
  },
  maxFileSize: {
    type: Number,
    default: 5 // MB
  },
  
  // Marks & Difficulty
  marks: {
    type: Number,
    required: true,
    min: 0.5
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium'
  },
  
  // Timer (per-question, optional)
  timer: {
    type: Number, // seconds
    default: null
  },
  
  // Ghost Mode
  isGhost: {
    type: Boolean,
    default: false
  },
  
  // AI Generation
  aiGenerated: {
    type: Boolean,
    default: false
  },
  aiModel: String,
  
  // Explanation & Feedback
  explanation: {
    type: String,
    default: ''
  },
  
  // MSQ Partial Marking
  partialMarking: {
    enabled: { type: Boolean, default: false },
    marksPerOption: Number, // Or null if equal division
    calculation: {
      type: String,
      enum: ['per_option', 'custom'],
      default: 'per_option'
    }
  },
  
  // Question Order
  order: {
    type: Number,
    default: 0
  },
  
  // Statistics
  stats: {
    totalAttempts: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    correctPercent: { type: Number, default: 0 }
  },
  
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  isDeleted: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Indexes
questionSchema.index({ testId: 1, questionId: 1 }, { unique: true }); // Each test has unique question IDs
questionSchema.index({ testId: 1, order: 1 });
questionSchema.index({ type: 1 });

// Method to check if answer is correct
questionSchema.methods.checkAnswer = function(studentAnswer) {
  if (this.type === 'mcq' || this.type === 'tf') {
    const isCorrect = studentAnswer === this.correctAnswer;
    return { isCorrect, score: isCorrect ? this.marks : 0, requiresManualGrading: false };
  }
  
  if (this.type === 'msq') {
    if (!Array.isArray(studentAnswer) || !Array.isArray(this.correctAnswer)) {
      return { isCorrect: false, score: 0 };
    }
    
    const correctSet = new Set(this.correctAnswer);
    const studentSet = new Set(studentAnswer);
    
    if (this.partialMarking.enabled) {
      let correctCount = 0;
      studentAnswer.forEach(ans => {
        if (correctSet.has(ans)) correctCount++;
      });
      
      const marksPerCorrect = this.partialMarking.marksPerOption || 
                               (this.marks / this.correctAnswer.length);
      const score = correctCount * marksPerCorrect;
      
      return {
        isCorrect: correctCount === this.correctAnswer.length && 
                   studentAnswer.length === this.correctAnswer.length,
        score: Math.min(score, this.marks),
        partialCredit: correctCount < this.correctAnswer.length
      };
    } else {
      // All or nothing
      const isCorrect = this.correctAnswer.every(ans => studentSet.has(ans)) &&
                        studentAnswer.every(ans => correctSet.has(ans));
      return {
        isCorrect,
        score: isCorrect ? this.marks : 0
      };
    }
  }
  
  if (this.type === 'blanks') {
    let correctCount = 0;
    this.blanksAnswers.forEach((blank, idx) => {
      const studentAns = studentAnswer[idx];
      const isCorrect = blank.acceptedAnswers.some(accepted => {
        if (blank.caseSensitive) {
          return studentAns === accepted;
        } else {
          return studentAns.toLowerCase() === accepted.toLowerCase();
        }
      });
      if (isCorrect) correctCount++;
    });
    
    const score = (correctCount / this.blanksAnswers.length) * this.marks;
    return {
      isCorrect: correctCount === this.blanksAnswers.length,
      score: score,
      correctBlanks: correctCount
    };
  }
  
  // For short, long, code, image - manual grading required
  return { requiresManualGrading: true };
};

// Method to update statistics
questionSchema.methods.updateStats = async function() {
  const Attempt = mongoose.model('Attempt');
  const attempts = await Attempt.find({
    testId: this.testId,
    'answers.questionId': this._id
  });
  
  let correctCount = 0;
  attempts.forEach(attempt => {
    const answer = attempt.answers.find(a => a.questionId.toString() === this._id.toString());
    if (answer && answer.isCorrect) correctCount++;
  });
  
  this.stats.totalAttempts = attempts.length;
  this.stats.correctCount = correctCount;
  this.stats.correctPercent = attempts.length > 0 ? 
    (correctCount / attempts.length) * 100 : 0;
  
  await this.save();
};

module.exports = mongoose.model('Question', questionSchema);
