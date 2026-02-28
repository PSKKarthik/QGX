const express = require('express');
const router = express.Router();
const { authGuard, roleGuard } = require('../middleware/auth');
const ann = require('../controllers/announcementController');

// All routes require auth
router.use(authGuard);

// Anyone can view announcements (filtered by role in controller)
router.get('/', ann.getAll);

// Teachers + Admin can create
router.post('/', roleGuard('teacher', 'admin'), ann.create);

// Teachers get their own announcements
router.get('/mine', roleGuard('teacher'), ann.getMine);

// Teachers + Admin can update/delete (ownership checked in controller)
router.put('/:id', roleGuard('teacher', 'admin'), ann.update);
router.delete('/:id', roleGuard('teacher', 'admin'), ann.remove);

module.exports = router;
