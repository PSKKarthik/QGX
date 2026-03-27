const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { authGuard, roleGuard } = require('../middleware/auth');

// Student-accessible endpoint (auth only, no teacher role required)
router.post('/explain-answer', authGuard, aiController.explainAnswer);

// All other AI routes require teacher authentication
router.use(authGuard, roleGuard('teacher'));

// Generate questions from text/content
router.post('/generate-from-text', aiController.generateFromText);

// Generate questions from topic/keywords
router.post('/generate-from-topic', aiController.generateFromTopic);

// Generate ghost/trap questions for cheat detection
router.post('/generate-ghost-questions', aiController.generateGhostQuestions);

// Improve/refine existing question
router.post('/improve-question', aiController.improveQuestion);

// Get AI generation statistics
router.get('/stats', aiController.getAIStats);

module.exports = router;
