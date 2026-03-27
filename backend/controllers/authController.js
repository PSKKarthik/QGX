const bcrypt = require('bcryptjs');
const logger = require('../config/logger');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { generateQGXId } = require('../utils/idGenerator');
const { generateOTP, getOTPExpiry } = require('../utils/otp');
const { sendEmail } = require('../config/mailer');

// ===================== SEND PHONE OTP (via Email) =====================

exports.sendPhoneOtp = async (req, res) => {
  try {
    const { email, phone } = req.body;

    if (!email || !phone) {
      return res.status(400).json({ message: 'Email and phone are required.' });
    }

    const otp = generateOTP();

    // Store OTP in a short-lived JWT (10 min expiry)
    const otpToken = jwt.sign(
      { phone, otp },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    );

    // Send OTP to email
    await sendEmail(
      email,
      'QGX Portal - Phone Verification Code',
      `<h2>Phone Verification</h2>
       <p>Your phone verification code for <strong>${phone}</strong>:</p>
       <p style="font-size: 32px; font-weight: bold; letter-spacing: 4px; color: #7c3aed;">${otp}</p>
       <p>This code expires in 10 minutes.</p>`
    );

    res.json({ message: 'Phone OTP sent to your email.', otpToken });
  } catch (error) {
    logger.error('Send Phone OTP Error:', error);
    res.status(500).json({ message: 'Server error sending OTP.' });
  }
};

// ===================== VERIFY PHONE OTP =====================

exports.verifyPhoneOtp = async (req, res) => {
  try {
    const { otpToken, otp } = req.body;

    const decoded = jwt.verify(otpToken, process.env.JWT_SECRET);

    if (decoded.otp !== otp) {
      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    // Generate a phoneVerified token the registration can use
    const phoneVerifiedToken = jwt.sign(
      { phone: decoded.phone, verified: true },
      process.env.JWT_SECRET,
      { expiresIn: '30m' }
    );

    res.json({ message: 'Phone verified!', phoneVerifiedToken });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(400).json({ message: 'OTP expired. Request a new one.' });
    }
    logger.error('Verify Phone OTP Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== REGISTER =====================

exports.register = async (req, res) => {
  try {
    const { fullName, email, phone, password, role, institution, phoneVerifiedToken } = req.body;

    // Verify phone was verified
    if (!phoneVerifiedToken) {
      return res.status(400).json({ message: 'Phone verification is required.' });
    }

    try {
      const phoneData = jwt.verify(phoneVerifiedToken, process.env.JWT_SECRET);
      if (!phoneData.verified || phoneData.phone !== phone) {
        return res.status(400).json({ message: 'Phone verification is invalid.' });
      }
    } catch (err) {
      return res.status(400).json({ message: 'Phone verification expired. Please verify again.' });
    }

    // Check if email or phone already exists
    const existingUser = await User.findOne({
      $or: [{ email }, { phone }],
    });
    if (existingUser) {
      const field = existingUser.email === email ? 'Email' : 'Phone';
      return res.status(400).json({ message: `${field} already registered.` });
    }

    // Generate unique QGX ID
    const qgxId = await generateQGXId(role);

    // Hash password
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Generate email OTP
    const emailOtpCode = generateOTP();

    // Create user
    const user = await User.create({
      qgxId,
      fullName,
      email,
      phone,
      password: hashedPassword,
      role,
      institution,
      isPhoneVerified: true,
      emailOtp: {
        code: emailOtpCode,
        expiresAt: getOTPExpiry(),
        attempts: 0,
      },
    });

    // Send OTP email
    await sendEmail(
      email,
      'QGX Portal - Verify Your Email',
      `<h2>Welcome to QGX Portal!</h2>
       <p>Your QGX ID: <strong>${qgxId}</strong></p>
       <p>Your verification code: <strong>${emailOtpCode}</strong></p>
       <p>This code expires in 10 minutes.</p>`
    );

    res.status(201).json({
      message: 'Registration successful! Check your email for the OTP.',
      qgxId: user.qgxId,
      userId: user._id,
    });
  } catch (error) {
    logger.error('Register Error:', error);
    res.status(500).json({ message: 'Server error during registration.' });
  }
};

// ===================== VERIFY EMAIL OTP =====================

exports.verifyEmailOtp = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ message: 'Email already verified.' });
    }

    // Check max attempts
    if (user.emailOtp.attempts >= 3) {
      return res.status(400).json({ message: 'Too many attempts. Request a new OTP.' });
    }

    // Check expiry
    if (new Date() > user.emailOtp.expiresAt) {
      return res.status(400).json({ message: 'OTP expired. Request a new one.' });
    }

    // Check code
    if (user.emailOtp.code !== otp) {
      user.emailOtp.attempts += 1;
      await user.save();
      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    // Mark verified
    user.isEmailVerified = true;
    user.emailOtp = undefined;
    await user.save();

    res.json({ message: 'Email verified successfully!' });
  } catch (error) {
    logger.error('Verify OTP Error:', error);
    res.status(500).json({ message: 'Server error during verification.' });
  }
};

// ===================== RESEND EMAIL OTP =====================

exports.resendEmailOtp = async (req, res) => {
  try {
    const { userId } = req.body;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ message: 'Email already verified.' });
    }

    const newOtp = generateOTP();
    user.emailOtp = {
      code: newOtp,
      expiresAt: getOTPExpiry(),
      attempts: 0,
    };
    await user.save();

    await sendEmail(
      user.email,
      'QGX Portal - New Verification Code',
      `<h2>New Verification Code</h2>
       <p>Your code: <strong>${newOtp}</strong></p>
       <p>This code expires in 10 minutes.</p>`
    );

    res.json({ message: 'New OTP sent to your email.' });
  } catch (error) {
    logger.error('Resend OTP Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== LOGIN (Student / Teacher) =====================

exports.login = async (req, res) => {
  try {
    const { identifier, password } = req.body;

    // Smart detection: identifier can be QGX ID, email, or phone
    const user = await User.findOne({
      $or: [
        { qgxId: identifier },
        { email: identifier.toLowerCase() },
        { phone: identifier },
      ],
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials.' });
    }

    // Check if email is verified
    if (!user.isEmailVerified) {
      return res.status(400).json({
        message: 'Please verify your email first.',
        userId: user._id,
        needsVerification: true,
      });
    }

    // Check if admin approved
    if (!user.isApproved) {
      return res.status(400).json({ message: 'Your account is pending admin approval.' });
    }

    // Check if account is disabled
    if (user.isDeleted) {
      return res.status(400).json({ message: 'Invalid credentials.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ message: 'Your account has been suspended. Please contact admin.' });
    }

    // Check password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials.' });
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user._id, qgxId: user.qgxId, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Set httpOnly cookie (primary auth transport)
    res.cookie('qgx_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    // Update last login timestamp
    await User.updateOne({ _id: user._id }, { lastLogin: new Date() });

    res.json({
      message: 'Login successful!',
      user: {
        id: user._id,
        qgxId: user.qgxId,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        institution: user.institution,
        xp: user.xp,
        mustChangePassword: user.mustChangePassword || false,
      },
    });
  } catch (error) {
    logger.error('Login Error:', error);
    res.status(500).json({ message: 'Server error during login.' });
  }
};

// ===================== ADMIN LOGIN =====================

exports.adminLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: 'Invalid admin credentials.' });
    }

    // Username check (constant-time safe via early return only on mismatch)
    if (username !== process.env.ADMIN_USERNAME) {
      return res.status(400).json({ message: 'Invalid admin credentials.' });
    }

    // Password check — must use bcrypt hash stored in ADMIN_PASSWORD_HASH
    const hash = process.env.ADMIN_PASSWORD_HASH;
    if (!hash) {
      logger.error('[SECURITY] ADMIN_PASSWORD_HASH is not set. Run scripts/hash-admin-password.js to generate it.');
      return res.status(500).json({ message: 'Admin login is not configured.' });
    }

    const isMatch = await bcrypt.compare(password, hash);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid admin credentials.' });
    }

    const token = jwt.sign(
      { id: 'admin', qgxId: 'ADMIN', role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Set httpOnly cookie (primary auth transport)
    res.cookie('qgx_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.json({
      message: 'Admin login successful!',
      user: {
        id: 'admin',
        qgxId: 'ADMIN',
        fullName: 'Administrator',
        role: 'admin',
      },
    });
  } catch (error) {
    logger.error('Admin Login Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== FORGOT PASSWORD =====================

exports.forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier || !identifier.trim()) {
      return res.status(400).json({ message: 'Please enter your email, phone, or QGX ID.' });
    }

    const trimmed = identifier.trim();

    // Normalize phone: if user types 10 digits, prepend +91
    let normalizedPhone = trimmed.replace(/[\s\-]/g, '');
    if (/^\d{10}$/.test(normalizedPhone)) {
      normalizedPhone = '+91' + normalizedPhone;
    }

    const user = await User.findOne({
      $or: [
        { email: trimmed.toLowerCase() },
        { phone: normalizedPhone },
        { qgxId: trimmed.toUpperCase() },
      ],
    });

    if (!user) {
      return res.status(200).json({ message: 'If an account with that info exists, a reset PIN has been sent to the registered email.' });
    }

    const pin = generateOTP();
    user.resetPin = {
      code: pin,
      expiresAt: getOTPExpiry(),
      attempts: 0,
    };
    await user.save();

    const emailSent = await sendEmail(
      user.email,
      'QGX Portal - Password Reset PIN',
      `<h2>Password Reset</h2>
       <p>Your 6-digit PIN: <strong>${pin}</strong></p>
       <p>This PIN expires in 10 minutes. Max 3 attempts.</p>`
    );

    if (!emailSent) {
      return res.status(500).json({ message: 'Failed to send reset email. Please try again.' });
    }

    res.json({
      message: 'Reset PIN sent to your registered email.',
      userId: user._id,
    });
  } catch (error) {
    logger.error('Forgot Password Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== VERIFY RESET PIN =====================

exports.verifyResetPin = async (req, res) => {
  try {
    const { userId, pin } = req.body;

    const user = await User.findById(userId);
    if (!user || !user.resetPin?.code) {
      return res.status(400).json({ message: 'Invalid request.' });
    }

    if (user.resetPin.attempts >= 3) {
      return res.status(400).json({ message: 'Too many attempts. Request a new PIN.' });
    }

    if (new Date() > user.resetPin.expiresAt) {
      return res.status(400).json({ message: 'PIN expired. Request a new one.' });
    }

    if (user.resetPin.code !== pin) {
      user.resetPin.attempts += 1;
      await user.save();
      return res.status(400).json({ message: 'Invalid PIN.' });
    }

    // PIN is valid — clear PIN to prevent reuse, generate a short-lived token
    user.resetPin = undefined;
    await user.save();

    const resetToken = jwt.sign(
      { id: user._id, purpose: 'reset' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    res.json({ message: 'PIN verified!', resetToken });
  } catch (error) {
    logger.error('Verify PIN Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== RESET PASSWORD =====================

exports.resetPassword = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    if (decoded.purpose !== 'reset') {
      return res.status(400).json({ message: 'Invalid reset token.' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const salt = await bcrypt.genSalt(12);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetPin = undefined;
    await user.save();

    res.json({ message: 'Password reset successful! You can now login.' });
  } catch (error) {
    logger.error('Reset Password Error:', error);
    res.status(500).json({ message: 'Server error or invalid token.' });
  }
};

// ===================== GET PENDING USERS (Admin) =====================

exports.getPendingUsers = async (req, res) => {
  try {
    const users = await User.find({
      isEmailVerified: true,
      isApproved: false,
      isDeleted: false,
    }).select('-password -emailOtp -phoneOtp -resetPin');

    res.json({ users });
  } catch (error) {
    logger.error('Get Pending Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== APPROVE USER (Admin) =====================

exports.approveUser = async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findByIdAndUpdate(
      userId,
      { isApproved: true },
      { returnDocument: 'after' }
    ).select('-password -emailOtp -phoneOtp -resetPin');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Send approval email (non-blocking — don't fail if email fails)
    sendEmail(
      user.email,
      'QGX Portal - Account Approved!',
      `<h2>Congratulations, ${user.fullName}!</h2>
       <p>Your QGX account has been approved by the admin.</p>
       <p>Your QGX ID: <strong>${user.qgxId}</strong></p>
       <p>You can now login to the portal.</p>`
    ).catch(err => logger.error('Approve email failed:', err.message));

    res.json({ message: `User ${user.qgxId} approved!`, user });
  } catch (error) {
    logger.error('Approve Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== REJECT USER (Admin) =====================

exports.rejectUser = async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findByIdAndDelete(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({ message: `User ${user.qgxId} rejected and removed.` });
  } catch (error) {
    logger.error('Reject Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET CURRENT USER =====================

exports.getMe = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      return res.json({
        user: {
          id: 'admin',
          qgxId: 'ADMIN',
          fullName: 'Administrator',
          role: 'admin',
        },
      });
    }

    const user = await User.findById(req.user.id)
      .select('-password -emailOtp -phoneOtp -resetPin');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    res.json({ user });
  } catch (error) {
    logger.error('GetMe Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPDATE PROFILE =====================

exports.updateProfile = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      return res.status(400).json({ message: 'Admin profile cannot be updated.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const { fullName, phone, institution } = req.body;

    if (fullName) user.fullName = fullName.trim();

    if (phone && phone !== user.phone) {
      const phoneTaken = await User.findOne({ phone, _id: { $ne: user._id } });
      if (phoneTaken) {
        return res.status(400).json({ message: 'Phone number already in use.' });
      }
      user.phone = phone;
    }

    if (institution) user.institution = institution.trim();

    await user.save();

    // Update localStorage-friendly response
    const updated = user.toObject();
    delete updated.password;
    delete updated.emailOtp;
    delete updated.phoneOtp;
    delete updated.resetPin;

    res.json({ message: 'Profile updated.', user: updated });
  } catch (error) {
    logger.error('UpdateProfile Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== CHANGE PASSWORD =====================

exports.changePassword = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      return res.status(400).json({ message: 'Use admin settings to change PIN.' });
    }

    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current and new passwords are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.mustChangePassword = false;
    await user.save();

    res.json({ message: 'Password changed successfully.' });
  } catch (error) {
    logger.error('ChangePassword Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== LOGOUT =====================

exports.logout = (req, res) => {
  res.clearCookie('qgx_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
  });
  res.json({ message: 'Logged out successfully.' });
};
