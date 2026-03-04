const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const {
  createEntry,
  createRecurringClasses,
  cancelRecurringSeries,
  deleteRecurringSeries,
  getStudentEntries,
  getTeacherEntries,
  getAllEntries,
  getEntriesInRange,
  updateEntry,
  cancelClass,
  rescheduleClass,
  markComplete,
  uploadClassNotes,
  addRecordingLink,
  regenerateCode,
  getJitsiUrl,
  deleteEntry,
  getEntry
} = require('../controllers/timetableController');

// ===================== CREATE ENTRY =====================
// POST /api/timetable/create
router.post('/create', authGuard, roleGuard('teacher', 'admin'), createEntry);

// POST /api/timetable/create-recurring
router.post('/create-recurring', authGuard, roleGuard('teacher', 'admin'), createRecurringClasses);

// PATCH /api/timetable/series/:seriesId/cancel
router.patch('/series/:seriesId/cancel', authGuard, roleGuard('teacher', 'admin'), cancelRecurringSeries);

// DELETE /api/timetable/series/:seriesId
router.delete('/series/:seriesId', authGuard, roleGuard('teacher', 'admin'), deleteRecurringSeries);

// ===================== GET ENTRIES =====================
// GET /api/timetable/student/:id
router.get('/student/:id', authGuard, getStudentEntries);

// GET /api/timetable/teacher/:id
router.get('/teacher/:id', authGuard, roleGuard('teacher', 'admin'), getTeacherEntries);

// GET /api/timetable/admin/all
router.get('/admin/all', authGuard, roleGuard('admin'), getAllEntries);

// GET /api/timetable/range?start=...&end=...
router.get('/range', authGuard, getEntriesInRange);

// GET /api/timetable/:id
router.get('/:id', authGuard, getEntry);

// ===================== UPDATE ENTRY =====================
// PATCH /api/timetable/:id
router.patch('/:id', authGuard, roleGuard('teacher', 'admin'), updateEntry);

// ===================== CLASS ACTIONS =====================
// PATCH /api/timetable/:id/cancel
router.patch('/:id/cancel', authGuard, roleGuard('teacher', 'admin'), cancelClass);

// PATCH /api/timetable/:id/reschedule
router.patch('/:id/reschedule', authGuard, roleGuard('teacher', 'admin'), rescheduleClass);

// PATCH /api/timetable/:id/complete
router.patch('/:id/complete', authGuard, roleGuard('teacher', 'admin'), markComplete);

// ===================== CLASS NOTES & RECORDING =====================
// POST /api/timetable/:id/notes
router.post('/:id/notes', authGuard, roleGuard('teacher', 'admin'), uploadClassNotes);

// POST /api/timetable/:id/recording
router.post('/:id/recording', authGuard, roleGuard('teacher', 'admin'), addRecordingLink);

// ===================== ATTENDANCE CODE =====================
// PATCH /api/timetable/:id/regenerate-code
router.patch('/:id/regenerate-code', authGuard, roleGuard('teacher', 'admin'), regenerateCode);

// ===================== JITSI URL =====================
// GET /api/timetable/:id/jitsi-url
router.get('/:id/jitsi-url', authGuard, getJitsiUrl);

// ===================== DELETE ENTRY =====================
// DELETE /api/timetable/:id
router.delete('/:id', authGuard, roleGuard('teacher', 'admin'), deleteEntry);

module.exports = router;
