const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const fs = require('fs');
const path = require('path');
const { getMaterialType } = require('../middleware/upload');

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
    });

    res.status(201).json({ message: 'Course created!', course });
  } catch (error) {
    console.error('Create Course Error:', error);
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
      .limit(parseInt(limit));

    res.json({
      courses,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get Courses Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};

// ===================== GET COURSE BY ID =====================

exports.getById = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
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
    console.error('Get Course Error:', error);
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
      .limit(parseInt(limit));

    res.json({
      courses,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get My Courses Error:', error);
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
      .limit(parseInt(limit));

    // Get the course data
    const courseIds = enrollments.map(e => e.course);
    const courses = await Course.find({ _id: { $in: courseIds } }).select('-materials');

    // Merge enrollment date with course data
    const result = enrollments.map(e => {
      const course = courses.find(c => String(c._id) === String(e.course));
      return {
        ...course?.toObject(),
        enrolledAt: e.enrolledAt,
        enrollmentId: e._id,
      };
    }).filter(Boolean);

    res.json({
      courses: result,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get Enrolled Courses Error:', error);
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

    await course.save();

    res.json({ message: 'Course updated.', course });
  } catch (error) {
    console.error('Update Course Error:', error);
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
    console.error('Delete Course Error:', error);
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
    console.error('Add Material Error:', error);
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
          console.error('File delete error:', err);
        }
      });
    }

    course.materials.pull(req.params.materialId);
    await course.save();

    res.json({ message: 'Material removed.', course });
  } catch (error) {
    console.error('Remove Material Error:', error);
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
    console.error('Enroll Error:', error);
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
    console.error('Unenroll Error:', error);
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
      })),
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error('Get Enrolled Students Error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
};
