const Announcement = require('../models/Announcement');
const User = require('../models/User');

// ===================== CREATE ANNOUNCEMENT =====================

exports.create = async (req, res) => {
  try {
    const { title, content, targetAudience, priority } = req.body;

    if (!title || !content) {
      return res.status(400).json({ message: 'Title and content are required.' });
    }

    const isAdmin = req.user.role === 'admin';

    let createdByName = 'Admin';
    let institution = '';

    if (!isAdmin) {
      const user = await User.findById(req.user.id).select('fullName institution');
      if (!user) return res.status(404).json({ message: 'User not found.' });
      createdByName = user.fullName;
      institution = user.institution || '';
    }

    const announcement = await Announcement.create({
      title: title.trim(),
      content: content.trim(),
      targetAudience: targetAudience || 'all',
      priority: priority || 'normal',
      createdBy: isAdmin ? null : req.user.id,
      createdByName,
      createdByRole: isAdmin ? 'admin' : 'teacher',
      institution,
    });

    res.status(201).json({ message: 'Announcement posted!', announcement });
  } catch (error) {
    console.error('Create Announcement Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ANNOUNCEMENTS (for dashboards) =====================

exports.getAll = async (req, res) => {
  try {
    const { page = 1, limit = 20, target = '' } = req.query;
    const query = {};

    // Filter by target audience based on who's requesting
    if (req.user.role === 'student') {
      query.targetAudience = { $in: ['all', 'students'] };
    } else if (req.user.role === 'teacher') {
      query.targetAudience = { $in: ['all', 'teachers'] };
    }
    // Admin sees all

    // Optional target override (for admin filtering)
    if (target && req.user.role === 'admin') {
      query.targetAudience = target;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Announcement.countDocuments(query);

    const announcements = await Announcement.find(query)
      .sort({ priority: -1, createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({
      announcements,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get Announcements Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET MY ANNOUNCEMENTS (teacher) =====================

exports.getMine = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;

    const query = { createdBy: req.user.id };
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Announcement.countDocuments(query);

    const announcements = await Announcement.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({
      announcements,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get My Announcements Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPDATE ANNOUNCEMENT =====================

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, targetAudience, priority } = req.body;

    const announcement = await Announcement.findById(id);
    if (!announcement) {
      return res.status(404).json({ message: 'Announcement not found.' });
    }

    // Teachers can only edit their own
    if (req.user.role === 'teacher' && String(announcement.createdBy) !== req.user.id) {
      return res.status(403).json({ message: 'You can only edit your own announcements.' });
    }

    if (title) announcement.title = title.trim();
    if (content) announcement.content = content.trim();
    if (targetAudience) announcement.targetAudience = targetAudience;
    if (priority) announcement.priority = priority;

    await announcement.save();

    res.json({ message: 'Announcement updated.', announcement });
  } catch (error) {
    console.error('Update Announcement Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE ANNOUNCEMENT =====================

exports.remove = async (req, res) => {
  try {
    const { id } = req.params;

    const announcement = await Announcement.findById(id);
    if (!announcement) {
      return res.status(404).json({ message: 'Announcement not found.' });
    }

    // Teachers can only delete their own
    if (req.user.role === 'teacher' && String(announcement.createdBy) !== req.user.id) {
      return res.status(403).json({ message: 'You can only delete your own announcements.' });
    }

    await Announcement.findByIdAndDelete(id);

    res.json({ message: 'Announcement deleted.' });
  } catch (error) {
    console.error('Delete Announcement Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
