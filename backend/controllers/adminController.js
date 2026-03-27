const bcrypt = require('bcryptjs');
const logger = require('../config/logger');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const AdminSettings = require('../models/AdminSettings');
const { generateQGXId } = require('../utils/idGenerator');
const { sendEmail } = require('../config/mailer');
const cache = require('../utils/cache');
const { getKnownInstitutions, isKnownInstitution } = require('../config/institutions');

// Default rejection reasons
const REJECTION_REASONS = [
  'Invalid Institution Name',
  'Spam / Fake Name',
  'Duplicate Account',
  'Invalid Phone Number',
  'Unrecognized Institution Code',
  'Other',
];

// Helper: write audit log
async function writeAudit(action, targetUser, reason, details, performedBy) {
  try {
    await AuditLog.create({
      action,
      targetUserId: targetUser?._id || targetUser?.id,
      targetQgxId: targetUser?.qgxId || 'N/A',
      performedBy: performedBy || process.env.ADMIN_USERNAME || 'admin',
      reason: reason || undefined,
      details: details || undefined,
    });
  } catch (err) {
    logger.error('Audit log write failed:', err.message);
  }
}

// Helper: seed default PIN if not exists
async function ensureDefaultPin() {
  const existing = await AdminSettings.findOne({ key: 'pin' });
  if (!existing) {
    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash('0000', salt);
    await AdminSettings.create({ key: 'pin', value: hashed });
    console.log('Default admin PIN seeded (0000)');
  }
}
ensureDefaultPin();

// ===================== VERIFY PIN =====================

exports.verifyPin = async (req, res) => {
  try {
    const { pin } = req.body;

    if (!pin || pin.length !== 4) {
      return res.status(400).json({ message: 'Enter a 4-digit PIN.' });
    }

    const setting = await AdminSettings.findOne({ key: 'pin' });
    if (!setting) {
      return res.status(500).json({ message: 'PIN not configured.' });
    }

    const isMatch = await bcrypt.compare(pin, setting.value);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid PIN.' });
    }

    // Return a short-lived PIN session token (1 hour)
    const pinToken = jwt.sign(
      { pinVerified: true },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.json({ message: 'PIN verified.', pinToken });
  } catch (error) {
    logger.error('Verify PIN Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== CHANGE PIN =====================

exports.changePin = async (req, res) => {
  try {
    const { oldPin, newPin } = req.body;

    if (!newPin || newPin.length !== 4) {
      return res.status(400).json({ message: 'New PIN must be 4 digits.' });
    }

    const setting = await AdminSettings.findOne({ key: 'pin' });
    const isMatch = await bcrypt.compare(oldPin, setting.value);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current PIN is incorrect.' });
    }

    const salt = await bcrypt.genSalt(10);
    setting.value = await bcrypt.hash(newPin, salt);
    setting.updatedAt = new Date();
    await setting.save();

    await writeAudit('PIN_CHANGED', null, null, { changed: true });

    res.json({ message: 'PIN changed successfully.' });
  } catch (error) {
    logger.error('Change PIN Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET PENDING USERS (Digital Doorman) =====================

exports.getPendingUsers = async (req, res) => {
  try {
    const users = await User.find({
      isEmailVerified: true,
      isApproved: false,
      isDeleted: { $ne: true },
    }).select('-password -emailOtp -phoneOtp -resetPin').sort({ createdAt: -1 }).limit(200);

    // Add trust score to each user
    const usersWithTrust = users.map(u => {
      const user = u.toObject();
      let trustScore = 0;
      if (user.isEmailVerified) trustScore += 40;
      if (user.isPhoneVerified) trustScore += 40;
      if (isKnownInstitution(user.institution)) trustScore += 20;
      user.trustScore = trustScore;
      user.isKnownInstitution = isKnownInstitution(user.institution);
      return user;
    });

    res.json({ users: usersWithTrust, rejectionReasons: REJECTION_REASONS });
  } catch (error) {
    logger.error('Get Pending Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== AUTHORIZE USER (Digital Doorman) =====================

exports.authorizeUser = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findByIdAndUpdate(
      id,
      { isApproved: true, status: 'active' },
      { returnDocument: 'after' }
    ).select('-password -emailOtp -phoneOtp -resetPin');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await writeAudit('USER_AUTHORIZED', user);

    // Send welcome email (non-blocking)
    sendEmail(
      user.email,
      'QGX Portal - Account Approved!',
      `<h2>Welcome to QGX, ${user.fullName}!</h2>
       <p>Your account has been authorized by the admin.</p>
       <p>Your QGX ID: <strong style="font-size: 20px; color: #7c3aed;">${user.qgxId}</strong></p>
       <p>You can now login to the portal.</p>`
    ).catch(err => logger.error('Approve email failed:', err.message));

    res.json({ message: `${user.qgxId} authorized!`, user });
  } catch (error) {
    logger.error('Authorize Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DISCARD USER (Digital Doorman) =====================

exports.discardUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const user = await User.findByIdAndDelete(id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await writeAudit('USER_DISCARDED', user, reason || 'No reason provided');

    // Send rejection email (non-blocking)
    sendEmail(
      user.email,
      'QGX Portal - Registration Not Approved',
      `<h2>Hi ${user.fullName},</h2>
       <p>Unfortunately, your QGX registration was not approved.</p>
       <p><strong>Reason:</strong> ${reason || 'Not specified'}</p>
       <p>If you believe this is an error, please contact the admin.</p>`
    ).catch(err => logger.error('Reject email failed:', err.message));

    res.json({ message: `${user.qgxId} discarded.` });
  } catch (error) {
    logger.error('Discard Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ALL USERS (Identity Vault) =====================

exports.getAllUsers = async (req, res) => {
  try {
    const {
      search = '',
      role = '',
      status = '',
      page = 1,
      limit = 20,
      showDeleted = 'false',
      institution = '',
      dateFrom = '',
      dateTo = '',
      hasNotes = '',
      isPinned = '',
      sort = 'newest',
    } = req.query;

    const query = {};

    // Search across name, QGX ID, email, phone
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { qgxId: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }

    // Role filter
    if (role && role !== 'all') {
      query.role = role;
    }

    // Status filter
    if (status === 'deleted') {
      query.isDeleted = true;
    } else {
      if (status && status !== 'all') {
        query.status = status;
      }
      if (showDeleted !== 'true') {
        query.isDeleted = { $ne: true };
      }
    }

    // Institution filter
    if (institution) {
      query.institution = { $regex: institution, $options: 'i' };
    }

    // Date range filter
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) query.createdAt.$lte = new Date(dateTo + 'T23:59:59.999Z');
    }

    // Has notes filter
    if (hasNotes === 'true') {
      query.adminNotes = { $nin: [null, ''] };
    }

    // Is pinned filter
    if (isPinned === 'true') {
      query.isPinned = true;
    }

    // Build sort object (pinned always first)
    let sortObj = { isPinned: -1 };
    switch (sort) {
      case 'oldest': sortObj.createdAt = 1; break;
      case 'name-asc': sortObj.fullName = 1; break;
      case 'name-desc': sortObj.fullName = -1; break;
      default: sortObj.createdAt = -1; // newest
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await User.countDocuments(query);

    const users = await User.find(query)
      .select('-password -emailOtp -phoneOtp -resetPin')
      .sort(sortObj)
      .skip(skip)
      .limit(parseInt(limit))
      .lean(); // Use lean() for better performance on read-only queries

    // Also return distinct institutions for the filter dropdown
    const institutions = await User.distinct('institution', { isDeleted: { $ne: true } });

    res.json({
      users,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
      institutions,
    });
  } catch (error) {
    logger.error('Get All Users Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== CREATE USER (Admin Override) =====================

exports.createUser = async (req, res) => {
  try {
    const { fullName, email, phone, role, institution, password } = req.body;

    if (!fullName || !email || !phone || !role || !institution) {
      return res.status(400).json({ message: 'All fields are required.' });
    }

    // Check duplicates
    const existing = await User.findOne({ $or: [{ email }, { phone }] });
    if (existing) {
      const field = existing.email === email ? 'Email' : 'Phone';
      return res.status(400).json({ message: `${field} already registered.` });
    }

    const qgxId = await generateQGXId(role);
    const actualPassword = password || 'QGX@12345';

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(actualPassword, salt);

    const user = await User.create({
      qgxId,
      fullName,
      email,
      phone,
      password: hashedPassword,
      role,
      institution,
      isEmailVerified: true,
      isPhoneVerified: true,
      isApproved: true,
      status: 'active',
      mustChangePassword: true,
    });

    await writeAudit('USER_CREATED', user, null, { adminOverride: true });

    // Send welcome email (non-blocking)
    sendEmail(
      email,
      'QGX Portal - Account Created',
      `<h2>Welcome to QGX, ${fullName}!</h2>
       <p>An admin has created your account.</p>
       <p>Your QGX ID: <strong style="font-size: 20px; color: #7c3aed;">${qgxId}</strong></p>
       <p>Your temporary password: <strong>${actualPassword}</strong></p>
       <p>Please login and change your password.</p>`
    ).catch(err => logger.error('Create user email failed:', err.message));

    res.status(201).json({
      message: `User ${qgxId} created!`,
      user: {
        _id: user._id,
        qgxId: user.qgxId,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        institution: user.institution,
        status: user.status,
        isEmailVerified: user.isEmailVerified,
        isPhoneVerified: user.isPhoneVerified,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    logger.error('Create User Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET SINGLE USER =====================

exports.getUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id).select('-password -emailOtp -phoneOtp -resetPin');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }
    res.json({ user });
  } catch (error) {
    logger.error('Get User Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPDATE USER =====================

exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Prevent updating sensitive fields directly
    delete updates.password;
    delete updates._id;
    delete updates.qgxId;

    const oldUser = await User.findById(id).select('-password');
    if (!oldUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Sync isApproved with status
    if (updates.status === 'active') updates.isApproved = true;
    if (updates.status === 'suspended') updates.isApproved = false;

    const user = await User.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: 'after' }
    ).select('-password -emailOtp -phoneOtp -resetPin');

    // Build change details
    const changes = {};
    for (const key of Object.keys(updates)) {
      if (String(oldUser[key]) !== String(updates[key])) {
        changes[key] = { from: oldUser[key], to: updates[key] };
      }
    }

    await writeAudit('USER_UPDATED', user, null, changes);

    res.json({ message: `${user.qgxId} updated.`, user });
  } catch (error) {
    logger.error('Update User Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== SOFT DELETE USER =====================

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const reason = (req.body && req.body.reason) || 'Soft deleted by admin';

    const user = await User.findByIdAndUpdate(
      id,
      { isDeleted: true, deletedAt: new Date(), status: 'suspended', isApproved: false },
      { returnDocument: 'after' }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await writeAudit('USER_DELETED', user, reason);

    res.json({ message: `${user.qgxId} moved to bin.` });
  } catch (error) {
    logger.error('Delete User Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== RESTORE USER =====================

exports.restoreUser = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findByIdAndUpdate(
      id,
      { isDeleted: false, deletedAt: null, status: 'active', isApproved: true },
      { returnDocument: 'after' }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    await writeAudit('USER_RESTORED', user);

    // Welcome back email (non-blocking)
    sendEmail(
      user.email,
      'QGX Portal - Account Restored',
      `<h2>Welcome back, ${user.fullName}!</h2>
       <p>Your QGX account has been restored by the admin.</p>
       <p>You can now login with your QGX ID: <strong>${user.qgxId}</strong></p>`
    ).catch(err => logger.error('Restore email failed:', err.message));

    res.json({ message: `${user.qgxId} restored.`, user });
  } catch (error) {
    logger.error('Restore User Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== PERMANENT DELETE =====================

exports.permanentDelete = async (req, res) => {
  try {
    const { id } = req.params;
    const { confirmQgxId } = req.body;

    const user = await User.findById(id).select('_id qgxId fullName email role');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (confirmQgxId !== user.qgxId) {
      return res.status(400).json({ message: 'QGX ID confirmation does not match.' });
    }

    await writeAudit('USER_DELETED', user, 'Permanent delete');
    await User.findByIdAndDelete(id);

    res.json({ message: `${user.qgxId} permanently deleted.` });
  } catch (error) {
    logger.error('Permanent Delete Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== RESET USER PASSWORD =====================

exports.resetUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();

    await writeAudit('USER_PASSWORD_RESET', user);

    res.json({ message: `Password reset for ${user.qgxId}.` });
  } catch (error) {
    logger.error('Reset Password Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET AUDIT LOGS =====================

exports.getAuditLogs = async (req, res) => {
  try {
    const { action = '', page = 1, limit = 30 } = req.query;

    const query = {};
    if (action) query.action = action;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await AuditLog.countDocuments(query);

    const logs = await AuditLog.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    res.json({
      logs,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    logger.error('Get Audit Logs Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET SETTINGS =====================

exports.getSettings = async (req, res) => {
  try {
    const settings = await AdminSettings.find({});
    const result = {};
    settings.forEach(s => {
      if (s.key !== 'pin') result[s.key] = s.value;
    });
    res.json({ settings: result });
  } catch (error) {
    logger.error('Get Settings Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== TOGGLE PIN USER =====================

exports.togglePin = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    user.isPinned = !user.isPinned;
    await user.save();

    await writeAudit('USER_UPDATED', user, null, { isPinned: { from: !user.isPinned, to: user.isPinned } });

    res.json({ message: `${user.qgxId} ${user.isPinned ? 'pinned' : 'unpinned'}.`, isPinned: user.isPinned });
  } catch (error) {
    logger.error('Toggle Pin Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== BULK ACTIONS =====================

exports.bulkAction = async (req, res) => {
  try {
    const { userIds, action, tag } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: 'No users selected.' });
    }

    let result;
    switch (action) {
      case 'activate':
        result = await User.updateMany(
          { _id: { $in: userIds }, isDeleted: { $ne: true } },
          { $set: { status: 'active', isApproved: true } }
        );
        await writeAudit('BULK_ACTION', null, null, { action: 'activate', count: result.modifiedCount, userIds });
        return res.json({ message: `${result.modifiedCount} users activated.` });

      case 'suspend':
        result = await User.updateMany(
          { _id: { $in: userIds }, isDeleted: { $ne: true } },
          { $set: { status: 'suspended', isApproved: false } }
        );
        await writeAudit('BULK_ACTION', null, null, { action: 'suspend', count: result.modifiedCount, userIds });
        return res.json({ message: `${result.modifiedCount} users suspended.` });

      case 'delete':
        result = await User.updateMany(
          { _id: { $in: userIds } },
          { $set: { isDeleted: true, deletedAt: new Date(), status: 'suspended', isApproved: false } }
        );
        await writeAudit('BULK_ACTION', null, null, { action: 'delete', count: result.modifiedCount, userIds });
        return res.json({ message: `${result.modifiedCount} users moved to bin.` });

      case 'tag':
        if (!tag || !tag.trim()) return res.status(400).json({ message: 'Tag is required.' });
        result = await User.updateMany(
          { _id: { $in: userIds } },
          { $addToSet: { tags: tag.trim() } }
        );
        await writeAudit('BULK_ACTION', null, null, { action: 'tag', tag: tag.trim(), count: result.modifiedCount, userIds });
        return res.json({ message: `Tag "${tag.trim()}" added to ${result.modifiedCount} users.` });

      default:
        return res.status(400).json({ message: 'Invalid action.' });
    }
  } catch (error) {
    logger.error('Bulk Action Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DASHBOARD STATS =====================

exports.getDashboardStats = async (req, res) => {
  try {
    // Try to get from cache first (5 minute TTL)
    const cached = cache.get('admin:dashboard:stats');
    if (cached) {
      return res.json(cached);
    }

    const totalStudents = await User.countDocuments({ role: 'student', isDeleted: { $ne: true } });
    const totalTeachers = await User.countDocuments({ role: 'teacher', isDeleted: { $ne: true } });
    const pendingApprovals = await User.countDocuments({ isEmailVerified: true, isApproved: false, isDeleted: { $ne: true } });
    const activeUsers = await User.countDocuments({ status: 'active', isDeleted: { $ne: true } });
    const suspendedUsers = await User.countDocuments({ status: 'suspended', isDeleted: { $ne: true } });
    const recentLogs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(5).lean();

    // XP Statistics
    const xpStats = await User.aggregate([
      { $match: { role: 'student', isDeleted: { $ne: true }, isApproved: true } },
      {
        $group: {
          _id: null,
          totalXP: { $sum: '$xp' },
          avgXP: { $avg: '$xp' },
          maxXP: { $max: '$xp' },
          minXP: { $min: '$xp' }
        }
      }
    ]);

    const xpData = xpStats.length > 0 ? xpStats[0] : { totalXP: 0, avgXP: 0, maxXP: 0, minXP: 0 };

    const response = {
      stats: {
        totalStudents,
        totalTeachers,
        pendingApprovals,
        activeUsers,
        suspendedUsers,
        totalUsers: totalStudents + totalTeachers,
      },
      xpStats: {
        totalXP: xpData.totalXP,
        avgXP: Math.round(xpData.avgXP),
        maxXP: xpData.maxXP,
        minXP: xpData.minXP
      },
      recentActivity: recentLogs,
    };

    // Cache for 5 minutes
    cache.set('admin:dashboard:stats', response, 5 * 60 * 1000);

    res.json(response);
  } catch (error) {
    logger.error('Dashboard Stats Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== XP MANAGEMENT =====================

// Adjust XP (add or subtract)
exports.adjustXP = async (req, res) => {
  try {
    const { userId, amount, reason } = req.body;

    if (!userId || !amount || !reason) {
      return res.status(400).json({ message: 'User ID, amount, and reason are required.' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.role !== 'student') {
      return res.status(400).json({ message: 'XP can only be adjusted for students.' });
    }

    const previousXP = user.xp || 0;
    const adjustment = parseInt(amount);
    const newXP = Math.max(0, previousXP + adjustment); // Don't allow negative XP

    user.xp = newXP;
    await user.save();

    await writeAudit('XP_ADJUST', user, reason, {
      previousXP,
      adjustment,
      newXP,
      performedBy: 'admin'
    });

    // Invalidate XP-related caches
    cache.delete('admin:dashboard:stats');
    // Clear all leaderboard cache entries
    cache.keys().filter(key => key.startsWith('xp:leaderboard:')).forEach(key => cache.delete(key));

    res.json({
      message: 'XP adjusted successfully',
      data: {
        userId: user._id,
        name: user.fullName,
        previousXP,
        adjustment,
        newXP
      }
    });
  } catch (error) {
    logger.error('Adjust XP Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Award bonus XP to student(s)
exports.awardBonusXP = async (req, res) => {
  try {
    const { userIds, amount, reason } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: 'At least one user ID is required.' });
    }

    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Amount must be a positive number.' });
    }

    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: 'Reason is required.' });
    }

    const users = await User.find({
      _id: { $in: userIds },
      role: 'student',
      isDeleted: { $ne: true }
    });

    if (users.length === 0) {
      return res.status(404).json({ message: 'No valid students found.' });
    }

    const results = [];
    for (const user of users) {
      const previousXP = user.xp || 0;
      user.xp = previousXP + parseInt(amount);
      await user.save();

      await writeAudit('XP_AWARD', user, reason, {
        previousXP,
        bonusXP: parseInt(amount),
        newXP: user.xp,
        performedBy: 'admin'
      });

      results.push({
        userId: user._id,
        name: user.fullName,
        previousXP,
        bonusXP: parseInt(amount),
        newXP: user.xp
      });
    }

    // Invalidate XP-related caches
    cache.delete('admin:dashboard:stats');
    cache.keys().filter(key => key.startsWith('xp:leaderboard:')).forEach(key => cache.delete(key));

    res.json({
      message: `Bonus XP awarded to ${results.length} student(s)`,
      data: results
    });
  } catch (error) {
    logger.error('Award Bonus XP Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Set XP to specific value
exports.setXP = async (req, res) => {
  try {
    const { userId, amount, reason } = req.body;

    if (!userId || amount === undefined || !reason) {
      return res.status(400).json({ message: 'User ID, amount, and reason are required.' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.role !== 'student') {
      return res.status(400).json({ message: 'XP can only be set for students.' });
    }

    const previousXP = user.xp || 0;
    const newXP = Math.max(0, parseInt(amount));

    user.xp = newXP;
    await user.save();

    await writeAudit('XP_SET', user, reason, {
      previousXP,
      newXP,
      performedBy: 'admin'
    });

    // Invalidate XP-related caches
    cache.delete('admin:dashboard:stats');
    cache.keys().filter(key => key.startsWith('xp:leaderboard:')).forEach(key => cache.delete(key));

    res.json({
      message: 'XP set successfully',
      data: {
        userId: user._id,
        name: user.fullName,
        previousXP,
        newXP
      }
    });
  } catch (error) {
    logger.error('Set XP Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Get XP Leaderboard with filters
exports.getXPLeaderboard = async (req, res) => {
  try {
    const { batch, institution, limit = 50 } = req.query;

    // Create cache key based on query params
    const cacheKey = `xp:leaderboard:${batch || 'all'}:${institution || 'all'}:${limit}`;
    
    // Try to get from cache first (10 minute TTL)
    const cached = cache.get(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const filter = {
      role: 'student',
      isDeleted: { $ne: true },
      isApproved: true
    };

    if (batch) filter.batch = batch;
    if (institution) filter.institution = institution;

    const leaderboard = await User.find(filter)
      .select('qgxId fullName email batch institution xp currentStreak longestStreak')
      .sort({ xp: -1 })
      .limit(parseInt(limit))
      .lean(); // Use lean() for better performance

    const response = { leaderboard };
    
    // Cache for 10 minutes
    cache.set(cacheKey, response, 10 * 60 * 1000);

    res.json(response);
  } catch (error) {
    logger.error('Get XP Leaderboard Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Get XP audit history for a student
exports.getXPAuditLog = async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 50 } = req.query;

    const user = await User.findById(userId).select('_id qgxId fullName xp');
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const logs = await AuditLog.find({
      targetUserId: userId,
      action: { $in: ['XP_ADJUST', 'XP_AWARD', 'XP_SET'] }
    })
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));

    res.json({
      user: {
        id: user._id,
        qgxId: user.qgxId,
        name: user.fullName,
        currentXP: user.xp
      },
      logs
    });
  } catch (error) {
    logger.error('Get XP Audit Log Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// Get XP distribution statistics
exports.getXPDistribution = async (req, res) => {
  try {
    const distribution = await User.aggregate([
      {
        $match: {
          role: 'student',
          isDeleted: { $ne: true },
          isApproved: true
        }
      },
      {
        $bucket: {
          groupBy: '$xp',
          boundaries: [0, 100, 500, 1000, 2500, 5000, 10000, 999999],
          default: 'Other',
          output: {
            count: { $sum: 1 },
            students: { $push: { name: '$fullName', xp: '$xp', qgxId: '$qgxId' } }
          }
        }
      }
    ]);

    const ranges = [
      { label: '0-100 XP', min: 0, max: 100 },
      { label: '100-500 XP', min: 100, max: 500 },
      { label: '500-1K XP', min: 500, max: 1000 },
      { label: '1K-2.5K XP', min: 1000, max: 2500 },
      { label: '2.5K-5K XP', min: 2500, max: 5000 },
      { label: '5K-10K XP', min: 5000, max: 10000 },
      { label: '10K+ XP', min: 10000, max: 999999 }
    ];

    const result = ranges.map((range, index) => {
      const bucket = distribution.find(d => d._id === range.min);
      return {
        range: range.label,
        count: bucket ? bucket.count : 0
      };
    });

    res.json({ distribution: result });
  } catch (error) {
    logger.error('Get XP Distribution Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== BULK IMPORT STUDENTS (CSV) =====================

function parseCSV(buffer) {
  const text = buffer.toString('utf-8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n').filter(l => l.trim());
  if (lines.length < 2) return [];

  // Parse a single CSV line respecting quoted fields
  const parseLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
        else { inQuotes = !inQuotes; }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = parseLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, ''));
  return lines.slice(1).map(line => {
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, i) => { row[h] = values[i] || ''; });
    return row;
  });
}

exports.importStudentsCSV = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'CSV file is required.' });

    const rows = parseCSV(req.file.buffer);
    if (rows.length === 0) return res.status(400).json({ message: 'CSV is empty or has no data rows.' });

    const created = [];
    const skipped = [];
    const errors = [];

    for (const row of rows) {
      const fullName = row['fullname'] || row['name'] || '';
      const email = (row['email'] || '').toLowerCase();
      const phone = row['phone'] || row['mobile'] || row['phonenumber'] || '';
      const institution = row['institution'] || row['college'] || row['school'] || '';
      const role = row['role'] || 'student';

      if (!fullName || !email || !phone || !institution) {
        errors.push({ email: email || '(blank)', reason: 'Missing required field (fullName, email, phone, institution).' });
        continue;
      }

      if (!['student', 'teacher'].includes(role)) {
        errors.push({ email, reason: `Invalid role "${role}". Must be student or teacher.` });
        continue;
      }

      const existing = await User.findOne({ $or: [{ email }, { phone }] });
      if (existing) {
        skipped.push({ email, reason: existing.email === email ? 'Email already registered.' : 'Phone already registered.' });
        continue;
      }

      try {
        const qgxId = await generateQGXId(role);
        const tempPassword = 'QGX@' + Math.random().toString(36).slice(-6).toUpperCase();
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(tempPassword, salt);

        const user = await User.create({
          qgxId, fullName, email, phone,
          password: hashedPassword, role, institution,
          isEmailVerified: true, isPhoneVerified: true,
          isApproved: true, status: 'active',
          mustChangePassword: true,
        });

        await writeAudit('USER_CREATED', user, null, { source: 'csv_import' });

        sendEmail(
          email,
          'QGX Portal - Account Created',
          `<h2>Welcome to QGX, ${fullName}!</h2>
           <p>Your account has been created via bulk import.</p>
           <p>Your QGX ID: <strong style="font-size:20px;color:#7c3aed;">${qgxId}</strong></p>
           <p>Your temporary password: <strong>${tempPassword}</strong></p>
           <p>Please login and change your password immediately.</p>`
        ).catch(e => logger.error(`CSV import email failed for ${email}:`, e.message));

        created.push({ email, qgxId, fullName, role });
      } catch (err) {
        errors.push({ email, reason: err.message });
      }
    }

    res.status(201).json({
      message: `Import complete. Created: ${created.length}, Skipped: ${skipped.length}, Errors: ${errors.length}.`,
      created,
      skipped,
      errors,
    });
  } catch (error) {
    logger.error('Import Students CSV Error:', error);
    res.status(500).json({ message: 'Server error.', error: error.message });
  }
};

// ===================== RESEND CREDENTIALS =====================

exports.resendCredentials = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (!user.email) {
      return res.status(400).json({ message: 'User has no email address on file.' });
    }

    // Generate a new temporary password
    const tempPassword = 'QGX@' + Math.random().toString(36).slice(-6).toUpperCase();
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(tempPassword, salt);
    await user.save();

    await writeAudit('CREDENTIALS_RESENT', user, null, { performedBy: 'admin' });

    await sendEmail(
      user.email,
      'QGX Portal - Your Login Credentials',
      `<h2>Hi ${user.fullName},</h2>
       <p>Your QGX login credentials have been reset by an administrator.</p>
       <p><strong>QGX ID:</strong> <span style="font-size:20px;color:#7c3aed;">${user.qgxId}</span></p>
       <p><strong>New temporary password:</strong> <code style="font-size:18px;background:#f1f5f9;padding:4px 8px;border-radius:4px;">${tempPassword}</code></p>
       <p>Please log in and change your password as soon as possible.</p>`
    );

    res.json({ message: `Credentials sent to ${user.email}.` });
  } catch (error) {
    logger.error('Resend Credentials Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
