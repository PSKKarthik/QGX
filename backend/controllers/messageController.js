const mongoose = require('mongoose');
const logger = require('../config/logger');
const Message = require('../models/Message');
const User = require('../models/User');
const Notification = require('../models/Notification');
const socketModule = require('../socket');

// ===================== SEND MESSAGE =====================
exports.sendMessage = async (req, res) => {
  try {
    const senderId = req.user.id;
    const recipientId = req.params.userId;
    const { content } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Message content is required.' });
    }
    if (content.trim().length > 2000) {
      return res.status(400).json({ message: 'Message too long (max 2000 characters).' });
    }
    if (String(senderId) === String(recipientId)) {
      return res.status(400).json({ message: 'Cannot send a message to yourself.' });
    }

    const recipient = await User.findById(recipientId).select('_id fullName');
    if (!recipient) return res.status(404).json({ message: 'Recipient not found.' });

    const message = await Message.create({
      sender: senderId,
      recipient: recipientId,
      content: content.trim(),
    });

    const populated = await message.populate([
      { path: 'sender', select: 'fullName role profilePicture' },
      { path: 'recipient', select: 'fullName role profilePicture' },
    ]);

    // Real-time delivery via socket
    const io = socketModule.getIO();
    if (io) {
      socketModule.emitToUser(String(recipientId), 'new_message', populated);
    }

    // In-app notification for recipient
    const sender = await User.findById(senderId).select('fullName');
    const notif = await Notification.create({
      type: 'new_message',
      priority: 'medium',
      recipient: recipientId,
      sender: senderId,
      title: 'New Message',
      message: `${sender.fullName} sent you a message`,
      metadata: { link: '/dashboard/student.html#messages' },
    });
    if (io) socketModule.emitToUser(String(recipientId), 'notification', notif);

    res.status(201).json(populated);
  } catch (error) {
    logger.error('sendMessage error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET CONVERSATION =====================
exports.getConversation = async (req, res) => {
  try {
    const userId = req.user.id;
    const otherId = req.params.userId;
    const page = parseInt(req.query.page) || 1;
    const limit = 50;
    const skip = (page - 1) * limit;

    const messages = await Message.find({
      $or: [
        { sender: userId, recipient: otherId },
        { sender: otherId, recipient: userId },
      ],
      deletedBy: { $ne: userId },
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('sender', 'fullName role profilePicture')
      .populate('recipient', 'fullName role profilePicture');

    // Mark incoming messages as read
    await Message.updateMany(
      { sender: otherId, recipient: userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );

    // Emit read receipts to sender
    const io = socketModule.getIO();
    if (io) {
      socketModule.emitToUser(String(otherId), 'messages_read', { by: userId });
    }

    res.json(messages.reverse());
  } catch (error) {
    logger.error('getConversation error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET INBOX (conversation list) =====================
exports.getInbox = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);

    // Aggregate: for each unique conversation partner, get the latest message
    const threads = await Message.aggregate([
      {
        $match: {
          $or: [{ sender: userId }, { recipient: userId }],
          deletedBy: { $ne: userId },
        },
      },
      {
        $addFields: {
          partnerId: {
            $cond: [{ $eq: ['$sender', userId] }, '$recipient', '$sender'],
          },
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$partnerId',
          lastMessage: { $first: '$$ROOT' },
          unreadCount: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$recipient', userId] }, { $eq: ['$isRead', false] }] },
                1,
                0,
              ],
            },
          },
        },
      },
      { $sort: { 'lastMessage.createdAt': -1 } },
    ]);

    // Populate partner info
    const partnerIds = threads.map(t => t._id);
    const partners = await User.find({ _id: { $in: partnerIds } }).select(
      'fullName role profilePicture'
    );
    const partnerMap = {};
    partners.forEach(p => (partnerMap[String(p._id)] = p));

    const result = threads.map(t => ({
      partner: partnerMap[String(t._id)],
      lastMessage: t.lastMessage,
      unreadCount: t.unreadCount,
    }));

    res.json(result);
  } catch (error) {
    logger.error('getInbox error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET UNREAD COUNT =====================
exports.getUnreadCount = async (req, res) => {
  try {
    const count = await Message.countDocuments({
      recipient: req.user.id,
      isRead: false,
      deletedBy: { $ne: req.user.id },
    });
    res.json({ count });
  } catch (error) {
    logger.error('getUnreadCount error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE MESSAGE =====================
exports.deleteMessage = async (req, res) => {
  try {
    const message = await Message.findById(req.params.messageId);
    if (!message) return res.status(404).json({ message: 'Message not found.' });

    const userId = req.user.id;
    if (String(message.sender) !== String(userId) && String(message.recipient) !== String(userId)) {
      return res.status(403).json({ message: 'Forbidden.' });
    }

    // Soft-delete: hide only for this user
    if (!message.deletedBy.map(String).includes(String(userId))) {
      message.deletedBy.push(userId);
      await message.save();
    }

    res.json({ message: 'Message deleted.' });
  } catch (error) {
    logger.error('deleteMessage error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET USERS TO MESSAGE (search) =====================
exports.getMessageableUsers = async (req, res) => {
  try {
    const q = req.query.q || '';
    const user = await User.findById(req.user.id).select('institution role');

    // Students can message teachers & vice versa, within the same institution
    const roleFilter =
      user.role === 'student' ? { role: { $in: ['teacher', 'admin'] } } : { role: 'student' };

    const users = await User.find({
      ...roleFilter,
      institution: user.institution,
      isApproved: true,
      isDeleted: false,
      fullName: { $regex: q, $options: 'i' },
    })
      .select('fullName role profilePicture')
      .limit(20);

    res.json(users);
  } catch (error) {
    logger.error('getMessageableUsers error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
