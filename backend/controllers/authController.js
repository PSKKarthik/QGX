const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { generateQGXId } = require('../utils/idGenerator');
const { generateOTP, getOTPExpiry } = require('../utils/otp');
const { sendEmail } = require('../config/mailer');

// ===================== REGISTER =====================

exports.register = async (req, res) => {
  try {
    const { fullName, email, phone, password, role, institution } = req.body;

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
    const salt = await bcrypt.genSalt(10);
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
    console.error('Register Error:', error);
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
    console.error('Verify OTP Error:', error);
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
    console.error('Resend OTP Error:', error);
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

    res.json({
      message: 'Login successful!',
      token,
      user: {
        id: user._id,
        qgxId: user.qgxId,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        institution: user.institution,
        xp: user.xp,
      },
    });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ message: 'Server error during login.' });
  }
};

// ===================== ADMIN LOGIN =====================

exports.adminLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (
      username !== process.env.ADMIN_USERNAME ||
      password !== process.env.ADMIN_PASSWORD
    ) {
      return res.status(400).json({ message: 'Invalid admin credentials.' });
    }

    const token = jwt.sign(
      { id: 'admin', qgxId: 'ADMIN', role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Admin login successful!',
      token,
      user: {
        id: 'admin',
        qgxId: 'ADMIN',
        fullName: 'Administrator',
        role: 'admin',
      },
    });
  } catch (error) {
    console.error('Admin Login Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== FORGOT PASSWORD =====================

exports.forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body;

    const user = await User.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { phone: identifier },
        { qgxId: identifier },
      ],
    });

    if (!user) {
      return res.status(404).json({ message: 'No account found with that info.' });
    }

    const pin = generateOTP();
    user.resetPin = {
      code: pin,
      expiresAt: getOTPExpiry(),
      attempts: 0,
    };
    await user.save();

    await sendEmail(
      user.email,
      'QGX Portal - Password Reset PIN',
      `<h2>Password Reset</h2>
       <p>Your 6-digit PIN: <strong>${pin}</strong></p>
       <p>This PIN expires in 10 minutes. Max 3 attempts.</p>`
    );

    res.json({
      message: 'Reset PIN sent to your registered email.',
      userId: user._id,
    });
  } catch (error) {
    console.error('Forgot Password Error:', error);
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

    // PIN is valid — generate a short-lived token for password reset
    const resetToken = jwt.sign(
      { id: user._id, purpose: 'reset' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    res.json({ message: 'PIN verified!', resetToken });
  } catch (error) {
    console.error('Verify PIN Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== RESET PASSWORD =====================

exports.resetPassword = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    const decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    if (decoded.purpose !== 'reset') {
      return res.status(400).json({ message: 'Invalid reset token.' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetPin = undefined;
    await user.save();

    res.json({ message: 'Password reset successful! You can now login.' });
  } catch (error) {
    console.error('Reset Password Error:', error);
    res.status(500).json({ message: 'Server error or invalid token.' });
  }
};

// ===================== GET PENDING USERS (Admin) =====================

exports.getPendingUsers = async (req, res) => {
  try {
    const users = await User.find({
      isEmailVerified: true,
      isApproved: false,
    }).select('-password -emailOtp -phoneOtp -resetPin');

    res.json({ users });
  } catch (error) {
    console.error('Get Pending Error:', error);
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
      { new: true }
    ).select('-password -emailOtp -phoneOtp -resetPin');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Notify user via email
    await sendEmail(
      user.email,
      'QGX Portal - Account Approved!',
      `<h2>Congratulations, ${user.fullName}!</h2>
       <p>Your QGX account has been approved by the admin.</p>
       <p>Your QGX ID: <strong>${user.qgxId}</strong></p>
       <p>You can now login to the portal.</p>`
    );

    res.json({ message: `User ${user.qgxId} approved!`, user });
  } catch (error) {
    console.error('Approve Error:', error);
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
    console.error('Reject Error:', error);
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
    console.error('GetMe Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
