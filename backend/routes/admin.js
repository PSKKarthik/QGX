const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const admin = require('../controllers/adminController');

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
router.post('/users/create', admin.createUser);
router.post('/users/bulk', admin.bulkAction);
router.put('/users/:id', admin.updateUser);
router.put('/users/:id/delete', admin.deleteUser);
router.put('/users/:id/restore', admin.restoreUser);
router.put('/users/:id/toggle-pin', admin.togglePin);
router.delete('/users/:id/permanent', admin.permanentDelete);
router.put('/users/:id/reset-password', admin.resetUserPassword);

// Audit Logs
router.get('/audit-logs', admin.getAuditLogs);

// Settings
router.get('/settings', admin.getSettings);

module.exports = router;
