const Attempt = require('../models/Attempt');
const logger = require('../config/logger');
const Test = require('../models/Test');
const User = require('../models/User');
const QRCode = require('qrcode');

// Generate QR code for test
exports.generateQRCode = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    // Verify ownership
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Generate QR code data (shareable link)
    const qrData = test.shareableLink || `${process.env.FRONTEND_URL}/test/${test.testId}`;
    
    // Generate QR code as data URL
    const qrCodeDataURL = await QRCode.toDataURL(qrData, {
      width: 300,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff'
      }
    });
    
    // Save QR code to test
    test.qrCode = qrCodeDataURL;
    await test.save();
    
    res.json({
      message: 'QR code generated successfully',
      qrCode: qrCodeDataURL,
      shareableLink: qrData
    });
  } catch (error) {
    logger.error('Error generating QR code:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Upload webcam photo
exports.uploadWebcamPhoto = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { photoDataURL } = req.body;
    const userId = req.user.id;
    
    if (!photoDataURL) {
      return res.status(400).json({ message: 'Photo data is required' });
    }
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify ownership
    if (attempt.studentId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Check if already submitted
    if (attempt.submittedAt) {
      return res.status(400).json({ message: 'Attempt already submitted' });
    }
    
    // Add webcam photo
    attempt.webcamPhotos.push({
      url: photoDataURL, // Base64 data URL
      capturedAt: new Date(),
      flagged: false
    });
    
    attempt.webcamEnabled = true;
    
    await attempt.save();
    
    res.json({ 
      message: 'Webcam photo uploaded successfully',
      photoCount: attempt.webcamPhotos.length
    });
  } catch (error) {
    logger.error('Error uploading webcam photo:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Flag webcam photo (teacher action)
exports.flagWebcamPhoto = async (req, res) => {
  try {
    const { attemptId, photoIndex } = req.params;
    const { flagged, reason } = req.body;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId).populate('testId');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Check if photo exists
    if (!attempt.webcamPhotos[photoIndex]) {
      return res.status(404).json({ message: 'Photo not found' });
    }
    
    attempt.webcamPhotos[photoIndex].flagged = flagged;
    attempt.webcamPhotos[photoIndex].flagReason = reason;
    
    await attempt.save();
    
    res.json({ 
      message: 'Photo flagged successfully',
      photo: attempt.webcamPhotos[photoIndex]
    });
  } catch (error) {
    logger.error('Error flagging photo:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get red alerts for test
exports.getRedAlerts = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    const test = await Test.findById(testId)
      .populate('redAlerts.studentId', 'fullName qgxId email')
      .populate('redAlerts.attemptId');
    
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    // Verify ownership
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    res.json({
      redAlerts: test.redAlerts.map(alert => ({
        student: {
          id: alert.studentId._id,
          name: alert.studentId.fullName,
          qgxId: alert.studentId.qgxId,
          email: alert.studentId.email
        },
        attemptId: alert.attemptId._id,
        issue: alert.issue,
        reportedAt: alert.reportedAt
      })),
      total: test.redAlerts.length
    });
  } catch (error) {
    logger.error('Error fetching red alerts:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get anti-cheat report for attempt
exports.getAntiCheatReport = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const userId = req.user.id;
    
    const attempt = await Attempt.findById(attemptId)
      .populate('testId')
      .populate('studentId', 'fullName qgxId email');
    
    if (!attempt) {
      return res.status(404).json({ message: 'Attempt not found' });
    }
    
    // Verify test ownership
    if (attempt.testId.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    // Calculate cheat indicators
    const report = {
      student: {
        name: attempt.studentName,
        qgxId: attempt.studentQgxId,
        email: attempt.studentId.email
      },
      attemptId: attempt.attemptId,
      submittedAt: attempt.submittedAt,
      cheatLevel: attempt.cheatLevel,
      cheatScore: attempt.cheatScore,
      indicators: {
        tabSwitches: {
          count: attempt.tabSwitchCount,
          events: attempt.tabSwitches,
          severity: attempt.tabSwitchCount > 5 ? 'high' : attempt.tabSwitchCount > 2 ? 'medium' : 'low'
        },
        fullscreenExits: {
          count: attempt.fullscreenExitCount,
          events: attempt.fullscreenExits,
          severity: attempt.fullscreenExitCount > 3 ? 'high' : attempt.fullscreenExitCount > 1 ? 'medium' : 'low'
        },
        ghostQuestions: {
          totalAnswered: attempt.ghostAnswers.filter(g => g.answer).length,
          correctAnswers: attempt.ghostAnswers.filter(g => g.isCorrect).length,
          cheatScore: attempt.cheatScore,
          severity: attempt.cheatScore > 50 ? 'high' : attempt.cheatScore > 20 ? 'medium' : 'low'
        },
        webcamPhotos: {
          total: attempt.webcamPhotos.length,
          flagged: attempt.webcamPhotos.filter(p => p.flagged).length,
          photos: attempt.webcamPhotos
        },
        timing: {
          timeSpent: attempt.timeSpentSeconds,
          isLate: attempt.isLate,
          isAutoSubmitted: attempt.isAutoSubmitted,
          timeExtensions: attempt.timeExtensions
        }
      },
      redAlert: {
        sent: attempt.redAlertSent,
        reason: attempt.redAlertReason,
        at: attempt.redAlertAt
      },
      overallRisk: determineOverallRisk(attempt)
    };
    
    res.json(report);
  } catch (error) {
    logger.error('Error generating anti-cheat report:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Helper function to determine overall risk
function determineOverallRisk(attempt) {
  let riskScore = 0;
  
  // Cheat score from ghost questions
  if (attempt.cheatScore > 50) riskScore += 40;
  else if (attempt.cheatScore > 20) riskScore += 20;
  
  // Tab switches
  if (attempt.tabSwitchCount > 5) riskScore += 30;
  else if (attempt.tabSwitchCount > 2) riskScore += 15;
  
  // Fullscreen exits
  if (attempt.fullscreenExitCount > 3) riskScore += 20;
  else if (attempt.fullscreenExitCount > 1) riskScore += 10;
  
  // Flagged photos
  const flaggedPhotos = attempt.webcamPhotos.filter(p => p.flagged).length;
  if (flaggedPhotos > 0) riskScore += flaggedPhotos * 10;
  
  if (riskScore >= 70) return 'critical';
  if (riskScore >= 40) return 'high';
  if (riskScore >= 20) return 'medium';
  return 'low';
}

// Get anti-cheat summary for all attempts
exports.getAntiCheatSummary = async (req, res) => {
  try {
    const { testId } = req.params;
    const userId = req.user.id;
    
    const test = await Test.findById(testId);
    if (!test) {
      return res.status(404).json({ message: 'Test not found' });
    }
    
    // Verify ownership
    if (test.teacherId.toString() !== userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    const attempts = await Attempt.find({ 
      testId, 
      submittedAt: { $ne: null } 
    }).populate('studentId', 'fullName qgxId');
    
    const summary = {
      totalAttempts: attempts.length,
      cheatLevels: {
        clean: attempts.filter(a => a.cheatLevel === 'clean').length,
        low: attempts.filter(a => a.cheatLevel === 'low').length,
        suspicious: attempts.filter(a => a.cheatLevel === 'suspicious').length,
        high: attempts.filter(a => a.cheatLevel === 'high').length,
        detected: attempts.filter(a => a.cheatLevel === 'detected').length
      },
      redAlerts: test.redAlerts.length,
      averageTabSwitches: attempts.reduce((sum, a) => sum + a.tabSwitchCount, 0) / attempts.length,
      averageFullscreenExits: attempts.reduce((sum, a) => sum + a.fullscreenExitCount, 0) / attempts.length,
      studentsWithHighRisk: attempts.filter(a => 
        a.cheatLevel === 'high' || a.cheatLevel === 'detected'
      ).map(a => ({
        name: a.studentName,
        qgxId: a.studentQgxId,
        attemptId: a.attemptId,
        cheatScore: a.cheatScore,
        cheatLevel: a.cheatLevel
      }))
    };
    
    res.json(summary);
  } catch (error) {
    logger.error('Error generating anti-cheat summary:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
