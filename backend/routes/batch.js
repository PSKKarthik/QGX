const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  getAllBatches,
  getBatchById,
  createBatch,
  updateBatch,
  deleteBatch,
  getBatchStats,
  assignStudentsToBatch,
  removeStudentsFromBatch,
  getDepartments,
  bulkCreateBatches
} = require('../controllers/batchController');

// ==================== GET ROUTES ====================
// GET /api/batches - Get all batches (with optional filters)
router.get('/', authGuard, getAllBatches);

// GET /api/batches/stats - Get batch statistics
router.get('/stats', authGuard, roleGuard('admin'), getBatchStats);

// GET /api/batches/departments - Get list of departments
router.get('/departments', authGuard, getDepartments);

// GET /api/batches/:id - Get single batch by ID or batchId
router.get('/:id', authGuard, getBatchById);

// ==================== POST ROUTES ====================
// POST /api/batches - Create new batch (admin only)
router.post('/', authGuard, roleGuard('admin'), createBatch);

// POST /api/batches/bulk - Bulk create batches (admin only)
router.post('/bulk', authGuard, roleGuard('admin'), bulkCreateBatches);

// POST /api/batches/:id/assign-students - Assign students to batch (admin only)
router.post('/:id/assign-students', authGuard, roleGuard('admin'), assignStudentsToBatch);

// POST /api/batches/:id/remove-students - Remove students from batch (admin only)
router.post('/:id/remove-students', authGuard, roleGuard('admin'), removeStudentsFromBatch);

// ==================== PUT/PATCH ROUTES ====================
// PATCH /api/batches/:id - Update batch (admin only)
router.patch('/:id', authGuard, roleGuard('admin'), updateBatch);

// ==================== DELETE ROUTES ====================
// DELETE /api/batches/:id - Soft delete batch (admin only)
router.delete('/:id', authGuard, roleGuard('admin'), deleteBatch);

module.exports = router;
