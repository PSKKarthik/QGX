const Course = require('../models/Course');
const logger = require('../config/logger');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const fs = require('fs');
const path = require('path');
const { getMaterialType } = require('../middleware/upload');
const generateCertificate = require('../utils/generateCertificate');

// ===================== CREATE COURSE =====================

exports.create = async (req, res) => {
  try {
    const { title, description, code, subject, status, maxStudents, teacherId } = req.body;

    if (!title || !code) {
      return res.status(400).json({ message: 'Title and course code are required.' });
    }

    const isAdmin = req.user.role === 'admin';
    let teacher, teacherName, institution;

    if (isAdmin) {
      if (!teacherId) {
        return res.status(400).json({ message: 'Admin must specify a teacherId.' });
      }
      const teacherUser = await User.findById(teacherId).select('fullName institution role');
      if (!teacherUser || teacherUser.role !== 'teacher') {
        return res.status(404).json({ message: 'Teacher not found.' });
      }
      teacher = teacherUser._id;
      teacherName = teacherUser.fullName;
      institution = teacherUser.institution;
    } else {
      const user = await User.findById(req.user.id).select('fullName institution');
      if (!user) return res.status(404).json({ message: 'User not found.' });
      teacher = user._id;
      teacherName = user.fullName;
      institution = user.institution;
    }

    const course = await Course.create({
      title: title.trim(),
      description: (description || '').trim(),
      code: code.trim(),
      teacher,
      teacherName,
      institution,
      subject: (subject || '').trim(),
      status: status || 'draft',
      maxStudents: parseInt(maxStudents) || 0,
      prerequisites: Array.isArray(req.body.prerequisites) ? req.body.prerequisites : [],
    });

    res.status(201).json({ message: 'Course created!', course });
  } catch (error) {
    logger.error('Create Course Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ALL COURSES =====================

exports.getAll = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', status = '' } = req.query;
    const query = {};

    // Role-based filtering
    if (req.user.role === 'student') {
      const student = await User.findById(req.user.id).select('institution');
      if (!student) return res.status(404).json({ message: 'User not found.' });
      query.status = 'active';
      query.institution = student.institution;
    } else if (req.user.role === 'teacher') {
      query.teacher = req.user.id;
    }
    // Admin sees all

    // Status filter (admin only)
    if (status && req.user.role === 'admin') {
      if (status !== 'all') query.status = status;
    }

    // Search
    if (search) {
      query.$or = [
        { title: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { teacherName: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Course.countDocuments(query);

    const courses = await Course.find(query)
      .select('-materials')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    res.json({
      courses,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    logger.error('Get Courses Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET COURSE BY ID =====================

exports.getById = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id).populate('prerequisites', 'title code');
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    // Access check
    if (req.user.role === 'student') {
      if (course.status !== 'active') {
        return res.status(403).json({ message: 'Course not available.' });
      }
      const student = await User.findById(req.user.id).select('institution');
      if (!student || student.institution !== course.institution) {
        return res.status(403).json({ message: 'Access denied.' });
      }
    } else if (req.user.role === 'teacher') {
      if (String(course.teacher) !== req.user.id) {
        return res.status(403).json({ message: 'You can only view your own courses.' });
      }
    }
    // Admin: full access

    // Check if current user (student) is enrolled
    let isEnrolled = false;
    if (req.user.role === 'student') {
      const enrollment = await Enrollment.findOne({ course: course._id, student: req.user.id });
      isEnrolled = !!enrollment;
    }

    res.json({ course, isEnrolled });
  } catch (error) {
    logger.error('Get Course Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET MY COURSES (teacher) =====================

exports.getMyCourses = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const query = { teacher: req.user.id };

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Course.countDocuments(query);

    const courses = await Course.find(query)
      .select('-materials')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    res.json({
      courses,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    logger.error('Get My Courses Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ENROLLED COURSES (student) =====================

exports.getEnrolled = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Enrollment.countDocuments({ student: req.user.id });

    const enrollments = await Enrollment.find({ student: req.user.id })
      .sort({ enrolledAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    // Get the course data
    const courseIds = enrollments.map(e => e.course);
    const courses = await Course.find({ _id: { $in: courseIds } }).select('-materials').lean();

    // Merge enrollment date with course data
    const result = enrollments.map(e => {
      const course = courses.find(c => String(c._id) === String(e.course));
      return {
        ...course,
        enrolledAt: e.enrolledAt,
        enrollmentId: e._id,
        progressPercent: e.progressPercent || 0,
        isCompleted: e.isCompleted || false,
        completedAt: e.completedAt || null,
        courseXPEarned: e.courseXPEarned || 0,
      };
    }).filter(Boolean);

    res.json({
      courses: result,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    logger.error('Get Enrolled Courses Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPDATE COURSE =====================

exports.update = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    // Teacher can only edit own
    if (req.user.role === 'teacher' && String(course.teacher) !== req.user.id) {
      return res.status(403).json({ message: 'You can only edit your own courses.' });
    }

    const { title, description, code, subject, status, maxStudents, institution } = req.body;

    if (title) course.title = title.trim();
    if (description !== undefined) course.description = description.trim();
    if (code) course.code = code.trim();
    if (subject !== undefined) course.subject = subject.trim();
    if (status) course.status = status;
    if (maxStudents !== undefined) course.maxStudents = parseInt(maxStudents) || 0;
    if (institution && req.user.role === 'admin') course.institution = institution.trim();
    if (Array.isArray(req.body.prerequisites)) course.prerequisites = req.body.prerequisites;

    await course.save();

    res.json({ message: 'Course updated.', course });
  } catch (error) {
    logger.error('Update Course Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== DELETE (ARCHIVE) COURSE =====================

exports.deleteCourse = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    if (req.user.role === 'teacher' && String(course.teacher) !== req.user.id) {
      return res.status(403).json({ message: 'You can only archive your own courses.' });
    }

    course.status = 'archived';
    await course.save();

    res.json({ message: 'Course archived.' });
  } catch (error) {
    logger.error('Delete Course Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== ADD MATERIAL =====================

exports.addMaterial = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    if (req.user.role === 'teacher' && String(course.teacher) !== req.user.id) {
      return res.status(403).json({ message: 'You can only add materials to your own courses.' });
    }

    const { title, description, type, url, content, downloadable } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Title is required.' });
    }

    const materialData = {
      title: title.trim(),
      description: (description || '').trim(),
      downloadable: downloadable === 'false' ? false : true,
    };

    if (req.file) {
      // File upload path
      materialData.type = type || getMaterialType(req.file.originalname);
      materialData.fileName = req.file.originalname;
      materialData.fileSize = req.file.size;
      materialData.filePath = `courses/${req.params.courseId}/${req.file.filename}`;
    } else if (type === 'link') {
      if (!url || !url.trim()) {
        return res.status(400).json({ message: 'URL is required for link materials.' });
      }
      materialData.type = 'link';
      materialData.url = url.trim();
    } else if (type === 'note') {
      if (!content || !content.trim()) {
        return res.status(400).json({ message: 'Content is required for note materials.' });
      }
      materialData.type = 'note';
      materialData.content = content.trim();
    } else {
      return res.status(400).json({ message: 'A file, link URL, or note content is required.' });
    }

    course.materials.push(materialData);
    await course.save();

    res.status(201).json({ message: 'Material added.', course });
  } catch (error) {
    if (req.file) {
      fs.unlink(req.file.path, () => {});
    }
    logger.error('Add Material Error:', error);
    res.status(500).json({ message: error.message || 'Server error.' });
  }
};

// ===================== REMOVE MATERIAL =====================

exports.removeMaterial = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    if (req.user.role === 'teacher' && String(course.teacher) !== req.user.id) {
      return res.status(403).json({ message: 'You can only remove materials from your own courses.' });
    }

    const material = course.materials.id(req.params.materialId);
    if (!material) {
      return res.status(404).json({ message: 'Material not found.' });
    }

    // Delete physical file if it exists
    if (material.filePath) {
      const fullPath = path.join(__dirname, '..', 'uploads', material.filePath);
      fs.unlink(fullPath, (err) => {
        if (err && err.code !== 'ENOENT') {
          logger.error('File delete error:', err);
        }
      });
    }

    course.materials.pull(req.params.materialId);
    await course.save();

    res.json({ message: 'Material removed.', course });
  } catch (error) {
    logger.error('Remove Material Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== ENROLL =====================

exports.enroll = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    if (course.status !== 'active') {
      return res.status(400).json({ message: 'Course is not active.' });
    }

    const student = await User.findById(req.user.id).select('fullName institution');
    if (!student) return res.status(404).json({ message: 'User not found.' });

    if (student.institution !== course.institution) {
      return res.status(403).json({ message: 'This course is not available at your institution.' });
    }

    if (course.maxStudents > 0 && course.enrollmentCount >= course.maxStudents) {
      return res.status(400).json({ message: 'Course is full.' });
    }

    // Check already enrolled
    const existing = await Enrollment.findOne({ course: course._id, student: req.user.id });
    if (existing) {
      return res.status(400).json({ message: 'You are already enrolled in this course.' });
    }

    // Check prerequisites
    if (course.prerequisites && course.prerequisites.length > 0) {
      const completedEnrollments = await Enrollment.find({
        student: req.user.id,
        course: { $in: course.prerequisites },
        isCompleted: true,
      }).select('course');
      const completedIds = completedEnrollments.map(e => String(e.course));
      const missing = course.prerequisites.filter(p => !completedIds.includes(String(p)));
      if (missing.length > 0) {
        const missingCourses = await Course.find({ _id: { $in: missing } }).select('title');
        const names = missingCourses.map(c => c.title).join(', ');
        return res.status(403).json({
          message: `You must complete the following course(s) first: ${names}`,
          missingPrerequisites: missingCourses,
        });
      }
    }

    await Enrollment.create({
      course: course._id,
      student: req.user.id,
      studentName: student.fullName,
    });

    await Course.findByIdAndUpdate(course._id, { $inc: { enrollmentCount: 1 } });

    res.status(201).json({ message: 'Enrolled successfully!' });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ message: 'You are already enrolled in this course.' });
    }
    logger.error('Enroll Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UNENROLL =====================

exports.unenroll = async (req, res) => {
  try {
    const enrollment = await Enrollment.findOneAndDelete({
      course: req.params.courseId,
      student: req.user.id,
    });

    if (!enrollment) {
      return res.status(404).json({ message: 'You are not enrolled in this course.' });
    }

    await Course.findByIdAndUpdate(req.params.courseId, { $inc: { enrollmentCount: -1 } });

    res.json({ message: 'Unenrolled successfully.' });
  } catch (error) {
    logger.error('Unenroll Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET ENROLLED STUDENTS =====================

exports.getEnrolledStudents = async (req, res) => {
  try {
    const course = await Course.findById(req.params.courseId).select('teacher');
    if (!course) {
      return res.status(404).json({ message: 'Course not found.' });
    }

    if (req.user.role === 'teacher' && String(course.teacher) !== req.user.id) {
      return res.status(403).json({ message: 'You can only view students in your own courses.' });
    }

    const { page = 1, limit = 50 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await Enrollment.countDocuments({ course: req.params.courseId });

    const enrollments = await Enrollment.find({ course: req.params.courseId })
      .sort({ enrolledAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.json({
      students: enrollments.map(e => ({
        studentId: e.student,
        studentName: e.studentName,
        enrolledAt: e.enrolledAt,
        progressPercent: e.progressPercent || 0,
        isCompleted: e.isCompleted || false,
      })),
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    logger.error('Get Enrolled Students Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== MARK MATERIAL VIEWED =====================

exports.markMaterialViewed = async (req, res) => {
  try {
    const { courseId, materialId } = req.params;
    const studentId = req.user.id;

    const [course, enrollment] = await Promise.all([
      Course.findById(courseId),
      Enrollment.findOne({ course: courseId, student: studentId }),
    ]);

    if (!course) return res.status(404).json({ message: 'Course not found.' });
    if (!enrollment) return res.status(403).json({ message: 'Not enrolled in this course.' });

    const material = course.materials.id(materialId);
    if (!material) return res.status(404).json({ message: 'Material not found.' });

    // Idempotent — already viewed
    if (enrollment.viewedMaterials.includes(materialId)) {
      return res.json({
        message: 'Already viewed',
        progressPercent: enrollment.progressPercent,
        isCompleted: enrollment.isCompleted,
        xpAwarded: 0,
        viewedCount: enrollment.viewedMaterials.length,
        totalMaterials: course.materials.length,
      });
    }

    // Add to viewed list and recalculate progress
    enrollment.viewedMaterials.push(materialId);
    const totalMaterials = course.materials.length;
    enrollment.progressPercent = totalMaterials > 0
      ? Math.round((enrollment.viewedMaterials.length / totalMaterials) * 100)
      : 0;

    const MATERIAL_XP = 10;
    enrollment.courseXPEarned = (enrollment.courseXPEarned || 0) + MATERIAL_XP;

    // Award material XP
    await User.findByIdAndUpdate(studentId, { $inc: { xp: MATERIAL_XP } });
    const courseXPUpdate = await User.findOneAndUpdate(
      { _id: studentId, 'courseXP.courseId': courseId },
      { $inc: { 'courseXP.$.totalXP': MATERIAL_XP } }
    );
    if (!courseXPUpdate) {
      await User.findByIdAndUpdate(studentId, { $push: { courseXP: { courseId, totalXP: MATERIAL_XP } } });
    }

    let completionBonus = 0;
    let justCompleted = false;

    // Check if course is now 100% complete
    if (enrollment.progressPercent === 100 && !enrollment.isCompleted) {
      enrollment.isCompleted = true;
      enrollment.completedAt = new Date();

      const COMPLETION_XP = 500;
      completionBonus = COMPLETION_XP;
      enrollment.courseXPEarned += COMPLETION_XP;

      await User.findByIdAndUpdate(studentId, { $inc: { xp: COMPLETION_XP } });
      const completionUpdate = await User.findOneAndUpdate(
        { _id: studentId, 'courseXP.courseId': courseId },
        { $inc: { 'courseXP.$.totalXP': COMPLETION_XP } }
      );
      if (!completionUpdate) {
        await User.findByIdAndUpdate(studentId, { $push: { courseXP: { courseId, totalXP: COMPLETION_XP } } });
      }

      const { createNotification } = require('./notificationController');
      await createNotification({
        type: 'course_completed',
        priority: 'high',
        recipient: studentId,
        title: '🎓 Course Completed!',
        message: `Congratulations! You've completed "${course.title}" and earned ${COMPLETION_XP} XP!`,
        metadata: { courseId, xpAmount: COMPLETION_XP },
      });

      justCompleted = true;

      // Generate PDF certificate (non-blocking, best-effort)
      try {
        const certId = `QGX-${Date.now()}-${studentId.toString().slice(-6).toUpperCase()}`;
        const certsDir = path.join(__dirname, '../uploads/certificates');
        if (!fs.existsSync(certsDir)) fs.mkdirSync(certsDir, { recursive: true });
        const certFileName = `cert_${enrollment._id}.pdf`;
        const certFilePath = path.join(certsDir, certFileName);
        const student = await User.findById(studentId).select('fullName');
        await generateCertificate({
          studentName: student ? student.fullName : enrollment.studentName,
          courseName: course.title,
          teacherName: course.teacherName,
          institution: course.institution,
          completedAt: enrollment.completedAt,
          certId,
          outputPath: certFilePath,
        });
        enrollment.certificatePath = certFileName;
        enrollment.certId = certId;
      } catch (certErr) {
        logger.error('Certificate generation error (non-fatal):', certErr.message);
      }

      // Early/First-Finisher XP bonus (count completions before this save)
      try {
        const completionsBefore = await Enrollment.countDocuments({ course: courseId, isCompleted: true });
        let bonusXP = 0;
        let bonusTitle = '';
        let bonusMessage = '';
        if (completionsBefore === 0) {
          bonusXP = 200;
          bonusTitle = '🥇 First to Complete!';
          bonusMessage = `You were the FIRST student to complete "${course.title}"! Bonus: +200 XP!`;
        } else if (completionsBefore <= 2) {
          bonusXP = 100;
          bonusTitle = '🏆 Early Finisher!';
          bonusMessage = `You finished "${course.title}" in the top 3! Bonus: +100 XP!`;
        }
        if (bonusXP > 0) {
          completionBonus += bonusXP;
          await User.findByIdAndUpdate(studentId, { $inc: { xp: bonusXP } });
          await createNotification({
            type: 'xp_bonus',
            priority: 'high',
            recipient: studentId,
            title: bonusTitle,
            message: bonusMessage,
            metadata: { courseId, xpAmount: bonusXP },
          });
        }
      } catch (bonusErr) {
        logger.error('Early-finisher bonus error (non-fatal):', bonusErr.message);
      }
    } // end isCompleted block

    await enrollment.save();

    const { checkBadges } = require('./badgeController');
    checkBadges(studentId).catch(e => logger.error('Badge check error:', e));

    res.json({
      message: justCompleted ? 'Material viewed — Course completed! 🎓' : 'Material marked as viewed',
      progressPercent: enrollment.progressPercent,
      viewedCount: enrollment.viewedMaterials.length,
      totalMaterials: course.materials.length,
      isCompleted: enrollment.isCompleted,
      completedAt: enrollment.completedAt,
      xpAwarded: MATERIAL_XP + completionBonus,
      certId: enrollment.certId || null,
    });
  } catch (error) {
    logger.error('Mark Material Viewed Error:', error);
    res.status(500).json({ message: 'Server error.', error: error.message });
  }
};

// ===================== GET MY PROGRESS =====================

exports.getMyProgress = async (req, res) => {
  try {
    const { courseId } = req.params;
    const studentId = req.user.id;

    const [enrollment, course] = await Promise.all([
      Enrollment.findOne({ course: courseId, student: studentId }),
      Course.findById(courseId).select('materials title'),
    ]);

    if (!enrollment) return res.status(403).json({ message: 'Not enrolled in this course.' });

    res.json({
      progressPercent: enrollment.progressPercent || 0,
      viewedMaterials: enrollment.viewedMaterials || [],
      viewedCount: (enrollment.viewedMaterials || []).length,
      totalMaterials: course ? course.materials.length : 0,
      isCompleted: enrollment.isCompleted || false,
      completedAt: enrollment.completedAt || null,
      courseXPEarned: enrollment.courseXPEarned || 0,
      certId: enrollment.certId || null,
    });
  } catch (error) {
    logger.error('Get My Progress Error:', error);
    res.status(500).json({ message: 'Server error.', error: error.message });
  }
};

exports.downloadCertificate = async (req, res) => {
  try {
    const { courseId } = req.params;
    const studentId = req.user.id;

    const enrollment = await Enrollment.findOne({ course: courseId, student: studentId });
    if (!enrollment) return res.status(403).json({ message: 'Not enrolled.' });
    if (!enrollment.isCompleted) return res.status(400).json({ message: 'Course not yet completed.' });

    const certsDir = path.join(__dirname, '../uploads/certificates');

    // Regenerate if missing
    if (!enrollment.certificatePath || !fs.existsSync(path.join(certsDir, enrollment.certificatePath))) {
      const course = await Course.findById(courseId).select('title teacherName institution');
      if (!course) return res.status(404).json({ message: 'Course not found.' });

      const certId = enrollment.certId || `QGX-${Date.now()}-${studentId.toString().slice(-6).toUpperCase()}`;
      if (!fs.existsSync(certsDir)) fs.mkdirSync(certsDir, { recursive: true });
      const certFileName = `cert_${enrollment._id}.pdf`;
      const certFilePath = path.join(certsDir, certFileName);
      const student = await User.findById(studentId).select('fullName');

      await generateCertificate({
        studentName: student ? student.fullName : enrollment.studentName,
        courseName: course.title,
        teacherName: course.teacherName,
        institution: course.institution,
        completedAt: enrollment.completedAt || new Date(),
        certId,
        outputPath: certFilePath,
      });

      enrollment.certificatePath = certFileName;
      enrollment.certId = certId;
      await enrollment.save();
    }

    const filePath = path.join(certsDir, enrollment.certificatePath);
    res.setHeader('Content-Disposition', `attachment; filename="certificate_${enrollment.certId}.pdf"`);
    res.setHeader('Content-Type', 'application/pdf');
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    logger.error('Download Certificate Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== COURSE RATING =====================

exports.rateCourse = async (req, res) => {
  try {
    const { courseId } = req.params;
    const studentId = req.user.id;
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5.' });
    }

    const [enrollment, course] = await Promise.all([
      Enrollment.findOne({ course: courseId, student: studentId }),
      Course.findById(courseId),
    ]);

    if (!enrollment) return res.status(403).json({ message: 'Not enrolled in this course.' });
    if (!enrollment.isCompleted) return res.status(400).json({ message: 'Complete the course before rating.' });
    if (!course) return res.status(404).json({ message: 'Course not found.' });

    // Update existing rating or insert new one
    const existingIdx = course.ratings.findIndex(r => String(r.studentId) === studentId);
    if (existingIdx !== -1) {
      course.ratings[existingIdx].rating = rating;
      course.ratings[existingIdx].comment = comment || '';
    } else {
      const student = await User.findById(studentId).select('fullName');
      course.ratings.push({
        studentId,
        studentName: student ? student.fullName : 'Student',
        rating,
        comment: comment || '',
      });

      // Award XP for first-time rating
      const RATING_XP = 15;
      await User.findByIdAndUpdate(studentId, { $inc: { xp: RATING_XP } });
      const { createNotification } = require('./notificationController');
      createNotification({
        type: 'xp_gained',
        recipient: studentId,
        title: '+15 XP for Rating!',
        message: `You earned 15 XP for rating "${course.title}"`,
        metadata: { xpAmount: RATING_XP },
      }).catch(err => logger.error('Notification error (rating XP):', err));
    }

    // Recalculate average
    const total = course.ratings.reduce((sum, r) => sum + r.rating, 0);
    course.totalRatings = course.ratings.length;
    course.averageRating = Math.round((total / course.ratings.length) * 10) / 10;
    await course.save();

    res.json({ averageRating: course.averageRating, totalRatings: course.totalRatings });
  } catch (error) {
    logger.error('Rate Course Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getCourseRatings = async (req, res) => {
  try {
    const { courseId } = req.params;
    const course = await Course.findById(courseId).select('ratings averageRating totalRatings title');
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const ratings = course.ratings.map(r => ({
      studentName: r.studentName,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
    }));
    res.json({ ratings, averageRating: course.averageRating, totalRatings: course.totalRatings });
  } catch (error) {
    logger.error('Get Course Ratings Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

exports.getMyRating = async (req, res) => {
  try {
    const { courseId } = req.params;
    const studentId = req.user.id;
    const course = await Course.findById(courseId).select('ratings');
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    const mine = course.ratings.find(r => String(r.studentId) === studentId);
    res.json({ rating: mine ? mine.rating : null, comment: mine ? mine.comment : '' });
  } catch (error) {
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== UPLOAD COURSE THUMBNAIL =====================

exports.uploadThumbnail = async (req, res) => {
  try {
    const { courseId } = req.params;
    const teacherId = req.user.id;

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    if (String(course.teacher) !== teacherId) {
      return res.status(403).json({ message: 'Not your course.' });
    }
    if (!req.file) return res.status(400).json({ message: 'No image file provided.' });

    // Delete old thumbnail if present
    if (course.thumbnail) {
      const oldPath = path.join(__dirname, '../uploads/thumbnails', path.basename(course.thumbnail));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    course.thumbnail = `/uploads/thumbnails/${req.file.filename}`;
    await course.save();

    res.json({ message: 'Thumbnail uploaded.', thumbnail: course.thumbnail });
  } catch (error) {
    logger.error('Upload Thumbnail Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
