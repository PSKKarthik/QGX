const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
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

// Phone OTP (send via email)
router.post('/send-phone-otp', authController.sendPhoneOtp);

// Verify Phone OTP
router.post('/verify-phone-otp', authController.verifyPhoneOtp);

// Register new user
router.post('/register', registerValidation, validate, authController.register);

// Verify email OTP
router.post('/verify-email', authController.verifyEmailOtp);

// Resend email OTP
router.post('/resend-otp', authController.resendEmailOtp);

// Login (Student / Teacher)
router.post('/login', loginValidation, validate, authController.login);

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

// Update profile (name, phone, institution)
router.put('/profile', authGuard, authController.updateProfile);

// Change password
router.put('/change-password', authGuard, authController.changePassword);

// Logout — clears the httpOnly cookie
router.post('/logout', authController.logout);

// ==================== ADMIN ROUTES ====================

// Get pending (unapproved) users
router.get('/pending-users', authGuard, roleGuard('admin'), authController.getPendingUsers);

// Approve a user
router.put('/approve/:userId', authGuard, roleGuard('admin'), authController.approveUser);

// Reject a user
router.delete('/reject/:userId', authGuard, roleGuard('admin'), authController.rejectUser);

module.exports = router;
