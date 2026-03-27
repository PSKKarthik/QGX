const mongoose = require('mongoose');
const logger = require('../config/logger');
const { sendEmail } = require('../config/mailer');
const User = require('../models/User');
const Announcement = require('../models/Announcement');

// Build the targetAudience filter based on user role
function audienceFilter(role) {
  if (role === 'admin') return {};            // admin sees everything
  if (role === 'teacher') return { targetAudience: { $in: ['all', 'teachers'] } };
  return { targetAudience: { $in: ['all', 'students'] } }; // student
}

exports.getAll = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter = { isDeleted: false, ...audienceFilter(req.user.role) };
    const [announcements, total] = await Promise.all([
      Announcement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Announcement.countDocuments(filter),
    ]);

    const userId = req.user.id;
    const result = announcements.map(a => ({
      ...a,
      seenByMe: a.seenBy.some(s => String(s.userId) === userId),
      acknowledgedByMe: a.acknowledgedBy.some(s => String(s.userId) === userId),
    }));

    res.json({ announcements: result, totalPages: Math.ceil(total / limit), page });
  } catch (err) {
    logger.error('getAll announcements error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.create = async (req, res) => {
  try {
    const { title, content, targetAudience, priority } = req.body;
    if (!title || !content) return res.status(400).json({ message: 'Title and content are required.' });

    const ann = new Announcement({
      title: title.trim(),
      content: content.trim(),
      targetAudience: targetAudience || 'all',
      priority: priority || 'normal',
      createdBy: req.user.id,
      createdByName: req.user.fullName || req.user.name || 'Unknown',
      createdByRole: req.user.role,
      requiresAcknowledgement: priority === 'urgent',
    });
    await ann.save();

    // Send email for urgent announcements (non-blocking)
    if (priority === 'urgent' || priority === 'important') {
      const roleMap = { students: 'student', teachers: 'teacher' };
      const roleFilter = targetAudience && targetAudience !== 'all'
        ? { role: roleMap[targetAudience] || targetAudience, isApproved: true }
        : { isApproved: true };
      User.find(roleFilter).select('email fullName').then(users => {
        const subject = priority === 'urgent'
          ? `\uD83D\uDEA8 URGENT: ${ann.title}`
          : `\u26A0\uFE0F Important: ${ann.title}`;
        const html = `<h2>${ann.title}</h2><p>${ann.content}</p><hr/><p style="color:#888;font-size:12px;">QGX Portal Announcement</p>`;
        users.forEach(u => {
          sendEmail(u.email, subject, html).catch(e => logger.error('Announcement email error:', e.message));
        });
      }).catch(e => logger.error('Announcement email fetch error:', e.message));
    }

    res.status(201).json({ announcement: ann });
  } catch (err) {
    logger.error('create announcement error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getMine = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter = { createdBy: req.user.id, isDeleted: false };
    const [announcements, total] = await Promise.all([
      Announcement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Announcement.countDocuments(filter),
    ]);

    res.json({ announcements, totalPages: Math.ceil(total / limit), page });
  } catch (err) {
    logger.error('getMine announcements error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.update = async (req, res) => {
  try {
    const ann = await Announcement.findOne({ _id: req.params.id, isDeleted: false });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (String(ann.createdBy) !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not allowed.' });
    }
    const { title, content, targetAudience, priority } = req.body;
    if (title) ann.title = title.trim();
    if (content) ann.content = content.trim();
    if (targetAudience) ann.targetAudience = targetAudience;
    if (priority) {
      ann.priority = priority;
      ann.requiresAcknowledgement = priority === 'urgent';
    }
    ann.updatedAt = new Date();
    await ann.save();
    res.json({ announcement: ann });
  } catch (err) {
    logger.error('update announcement error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.remove = async (req, res) => {
  try {
    const ann = await Announcement.findOne({ _id: req.params.id, isDeleted: false });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (String(ann.createdBy) !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not allowed.' });
    }
    ann.isDeleted = true;
    await ann.save();
    res.json({ message: 'Announcement deleted.' });
  } catch (err) {
    logger.error('remove announcement error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.markSeen = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const ann = await Announcement.findOne({ _id: req.params.id, isDeleted: false });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    const alreadySeen = ann.seenBy.some(s => String(s.userId) === req.user.id);
    if (!alreadySeen) {
      ann.seenBy.push({ userId });
      await ann.save();
    }
    res.json({ ok: true });
  } catch (err) {
    logger.error('markSeen error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.acknowledge = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const ann = await Announcement.findOne({ _id: req.params.id, isDeleted: false });
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });

    const alreadyAcked = ann.acknowledgedBy.some(s => String(s.userId) === req.user.id);
    if (!alreadyAcked) {
      ann.acknowledgedBy.push({ userId });
      await ann.save();
    }
    res.json({ ok: true });
  } catch (err) {
    logger.error('acknowledge error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getPendingAcknowledge = async (req, res) => {
  try {
    const userId = req.user.id;
    const filter = {
      isDeleted: false,
      requiresAcknowledgement: true,
      'acknowledgedBy.userId': { $ne: new mongoose.Types.ObjectId(userId) },
      ...audienceFilter(req.user.role),
    };
    const pending = await Announcement.find(filter)
      .sort({ createdAt: -1 })
      .select('title content priority createdByName createdAt')
      .lean();
    res.json({ announcements: pending });
  } catch (err) {
    logger.error('getPendingAcknowledge error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
};
