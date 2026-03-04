const mongoose = require('mongoose');

// ===================== STUB — Phase 4 (Announcements) =====================
// This controller exists so the server starts without crashing.
// Full implementation comes in Phase 4.

let _announcements = [];
let _nextId = 1;

exports.getAll = async (req, res) => {
  try {
    const role = req.user.role;
    const visible = _announcements.filter(a => {
      if (a.isDeleted) return false;
      if (a.targetRoles && a.targetRoles.length > 0) return a.targetRoles.includes(role);
      return true;
    });
    res.json({ announcements: visible.slice().reverse() });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.create = async (req, res) => {
  try {
    const { title, message, type, targetRoles } = req.body;
    if (!title || !message) return res.status(400).json({ message: 'Title and message are required.' });
    const ann = {
      _id: String(_nextId++),
      title: title.trim(),
      message: message.trim(),
      type: type || 'general',
      targetRoles: targetRoles || [],
      postedBy: req.user.id,
      posterRole: req.user.role,
      isDeleted: false,
      createdAt: new Date(),
    };
    _announcements.push(ann);
    res.status(201).json({ announcement: ann });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getMine = async (req, res) => {
  try {
    const mine = _announcements.filter(a => !a.isDeleted && String(a.postedBy) === req.user.id);
    res.json({ announcements: mine.slice().reverse() });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.update = async (req, res) => {
  try {
    const ann = _announcements.find(a => String(a._id) === req.params.id && !a.isDeleted);
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (String(ann.postedBy) !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not allowed.' });
    }
    const { title, message, type } = req.body;
    if (title) ann.title = title.trim();
    if (message) ann.message = message.trim();
    if (type) ann.type = type;
    ann.updatedAt = new Date();
    res.json({ announcement: ann });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.remove = async (req, res) => {
  try {
    const ann = _announcements.find(a => String(a._id) === req.params.id && !a.isDeleted);
    if (!ann) return res.status(404).json({ message: 'Announcement not found.' });
    if (String(ann.postedBy) !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not allowed.' });
    }
    ann.isDeleted = true;
    res.json({ message: 'Announcement deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
};
