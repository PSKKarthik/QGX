const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const authController = require('../controllers/authController');

// Validation middleware
const registerValidation = [
  body('fullName').trim().notEmpty().withMessage('Full name is required'),
  body('email').isEmail().withMessage('Valid email is required'),
  body('phone').matches(/^\+91\d{10}$/).withMessage('Valid Indian phone number required (+91XXXXXXXXXX)'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('role').isIn(['student', 'teacher']).withMessage('Role must be student or teacher'),
  body('institution').trim().notEmpty().withMessage('Institution is required'),
];

const loginValidation = [
  body('identifier').trim().notEmpty().withMessage('QGX ID, email, or phone is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

// ==================== PUBLIC ROUTES ====================

// Register new user
router.post('/register', registerValidation, authController.register);

// Verify email OTP
router.post('/verify-email', authController.verifyEmailOtp);

// Resend email OTP
router.post('/resend-otp', authController.resendEmailOtp);

// Login (Student / Teacher)
router.post('/login', loginValidation, authController.login);

// Admin Login
router.post('/admin-login', authController.adminLogin);

// Forgot Password - send PIN
router.post('/forgot-password', authController.forgotPassword);

// Verify Reset PIN
router.post('/verify-reset-pin', authController.verifyResetPin);

// Reset Password
router.post('/reset-password', authController.resetPassword);

// ==================== PROTECTED ROUTES ====================

// Get current logged-in user
router.get('/me', authGuard, authController.getMe);

// ==================== ADMIN ROUTES ====================

// Get pending (unapproved) users
router.get('/pending-users', authGuard, roleGuard('admin'), authController.getPendingUsers);

// Approve a user
router.put('/approve/:userId', authGuard, roleGuard('admin'), authController.approveUser);

// Reject a user
router.delete('/reject/:userId', authGuard, roleGuard('admin'), authController.rejectUser);

module.exports = router;
