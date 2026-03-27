const express = require('express');
const router = express.Router();
const multer = require('multer');
const { body } = require('express-validator');
const { authGuard, roleGuard } = require('../middleware/auth');
const validate = require('../middleware/validate');
const admin = require('../controllers/adminController');

const createUserValidation = [
  body('fullName').trim().notEmpty().withMessage('Full name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('role').isIn(['student', 'teacher']).withMessage('Role must be student or teacher'),
  body('institution').trim().notEmpty().withMessage('Institution is required'),
];

// Memory storage for CSV uploads (no disk write needed)
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) cb(null, true);
    else cb(new Error('Only CSV files are allowed.'));
  },
});

// All admin routes require auth + admin role
router.use(authGuard, roleGuard('admin'));

// PIN
router.post('/verify-pin', admin.verifyPin);
router.put('/change-pin', admin.changePin);

// Dashboard
router.get('/stats', admin.getDashboardStats);

// Digital Doorman (Pending Approvals)
router.get('/pending', admin.getPendingUsers);
router.put('/authorize/:id', admin.authorizeUser);
router.put('/discard/:id', admin.discardUser);

// Identity Vault (All Users CRUD)
router.get('/users', admin.getAllUsers);
router.get('/users/:id', admin.getUser);
router.post('/users/create', createUserValidation, validate, admin.createUser);
router.post('/users/bulk', admin.bulkAction);
router.post('/users/import-csv', csvUpload.single('file'), admin.importStudentsCSV);
router.put('/users/:id', admin.updateUser);
router.put('/users/:id/delete', admin.deleteUser);
router.put('/users/:id/restore', admin.restoreUser);
router.put('/users/:id/toggle-pin', admin.togglePin);
router.delete('/users/:id/permanent', admin.permanentDelete);
router.put('/users/:id/reset-password', admin.resetUserPassword);
router.post('/users/:id/resend-credentials', admin.resendCredentials);

// Audit Logs
router.get('/audit-logs', admin.getAuditLogs);

// XP Management
router.post('/xp/adjust', admin.adjustXP);
router.post('/xp/award-bonus', admin.awardBonusXP);
router.post('/xp/set', admin.setXP);
router.get('/xp/leaderboard', admin.getXPLeaderboard);
router.get('/xp/audit/:userId', admin.getXPAuditLog);
router.get('/xp/distribution', admin.getXPDistribution);

// Settings
router.get('/settings', admin.getSettings);

module.exports = router;
