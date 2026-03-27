const Batch = require('../models/Batch');
const logger = require('../config/logger');
const User = require('../models/User');

// ==================== GET ALL BATCHES ====================
exports.getAllBatches = async (req, res) => {
  try {
    const { status, department, year, institution } = req.query;
    
    const filter = { isDeleted: false };
    
    if (status) filter.status = status;
    if (department) filter.department = department;
    if (year) filter.year = parseInt(year);
    if (institution) filter.institution = institution;
    
    const batches = await Batch.find(filter)
      .populate('coordinators', 'fullName qgxId email')
      .populate('metadata.classRepresentatives', 'fullName qgxId')
      .sort({ year: -1, department: 1 })
      .lean();
    
    res.json({ batches });
  } catch (error) {
    logger.error('Get batches error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== GET SINGLE BATCH ====================
exports.getBatchById = async (req, res) => {
  try {
    const { id } = req.params; // Can be MongoDB _id or batchId (e.g., CSE2026)
   
    const batch = await Batch.findOne({ 
      $or: [{ _id: id }, { batchId: id }],
      isDeleted: false 
    })
      .populate('coordinators', 'fullName qgxId email phone')
      .populate('metadata.classRepresentatives', 'fullName qgxId email');
    
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }
    
    // Get student list
    const students = await batch.getStudents();
    
    res.json({ 
      batch: batch.toObject(),
      students,
      studentCount: students.length
    });
  } catch (error) {
    logger.error('Get batch error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== CREATE BATCH ====================
exports.createBatch = async (req, res) => {
  try {
    const {
      batchId,
      department,
      fullName,
      year,
      startDate,
      expectedGraduation,
      currentSemester,
      institution,
      description,
      coordinators,
      specialization,
      tags
    } = req.body;
    
    // Validate required fields
    if (!batchId || !department || !fullName || !year || !institution) {
      return res.status(400).json({ message: 'Missing required fields: batchId, department, fullName, year, institution' });
    }
    
    // Check if batch already exists
    const existingBatch = await Batch.findOne({ batchId, isDeleted: false });
    if (existingBatch) {
      return res.status(400).json({ message: `Batch ${batchId} already exists` });
    }
    
    // Validate batchId format (DEPT+YEAR, e.g., CSE2026)
    const batchIdRegex = /^[A-Z]{2,6}\d{4}$/;
    if (!batchIdRegex.test(batchId)) {
      return res.status(400).json({ 
        message: 'Invalid batch ID format. Use DEPT+YEAR (e.g., CSE2026, ECE2025)'
      });
    }
    
    // Create batch
    const batchData = {
      batchId,
      department,
      fullName,
      year: parseInt(year),
      institution,
      currentSemester: currentSemester || 1,
      status: 'active',
      description: description || '',
      coordinators: coordinators || [],
      metadata: {
        specialization: specialization || '',
        tags: tags || []
      }
    };
    
    if (startDate) batchData.startDate = new Date(startDate);
    if (expectedGraduation) batchData.expectedGraduation = new Date(expectedGraduation);
    
    const batch = await Batch.create(batchData);
    
    // Update student count
    await batch.updateStudentCount();
    
    res.status(201).json({
      message: 'Batch created successfully',
      batch
    });
  } catch (error) {
    logger.error('Create batch error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== UPDATE BATCH ====================
exports.updateBatch = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    
    const batch = await Batch.findOne({ 
      $or: [{ _id: id }, { batchId: id }],
      isDeleted: false 
    });
    
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }
    
    // Update allowed fields
    const allowedUpdates = [
      'fullName', 'description', 'currentSemester', 'status',
      'startDate', 'expectedGraduation', 'coordinators'
    ];
    
    allowedUpdates.forEach(field => {
      if (updates[field] !== undefined) {
        batch[field] = updates[field];
      }
    });
    
    // Handle metadata updates
    if (updates.specialization !== undefined) {
      batch.metadata.specialization = updates.specialization;
    }
    if (updates.tags !== undefined) {
      batch.metadata.tags = updates.tags;
    }
    if (updates.classRepresentatives !== undefined) {
      batch.metadata.classRepresentatives = updates.classRepresentatives;
    }
    
    await batch.save();
    await batch.updateStudentCount(); // Refresh count
    
    res.json({
      message: 'Batch updated successfully',
      batch
    });
  } catch (error) {
    logger.error('Update batch error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== DELETE BATCH (SOFT DELETE) ====================
exports.deleteBatch = async (req, res) => {
  try {
    const { id } = req.params;
    
    const batch = await Batch.findOne({ 
      $or: [{ _id: id }, { batchId: id }],
      isDeleted: false 
    });
    
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }
    
    // Check if batch has students
    const studentCount = await User.countDocuments({ 
      batch: batch.batchId, 
      role: 'student',
      isDeleted: false 
    });
    
    if (studentCount > 0) {
      return res.status(400).json({ 
        message: `Cannot delete batch ${batch.batchId}. It has ${studentCount} active students. Please reassign them first.`
      });
    }
    
    batch.isDeleted = true;
    batch.deletedAt = new Date();
    batch.deletedBy = req.user.id;
    batch.status = 'archived';
    await batch.save();
    
    res.json({
      message: `Batch ${batch.batchId} deleted successfully`
    });
  } catch (error) {
    logger.error('Delete batch error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== GET BATCH STATISTICS ====================
exports.getBatchStats = async (req, res) => {
  try {
    const totalBatches = await Batch.countDocuments({ isDeleted: false });
    const activeBatches = await Batch.countDocuments({ isDeleted: false, status: 'active' });
    
    // Get department-wise distribution
    const departmentStats = await Batch.aggregate([
      { $match: { isDeleted: false, status: 'active' } },
      { $group: { _id: '$department', count: { $sum: 1 }, totalStudents: { $sum: '$totalStudents' } } },
      { $sort: { count: -1 } }
    ]);
    
    // Get year-wise distribution
    const yearStats = await Batch.aggregate([
      { $match: { isDeleted: false, status: 'active' } },
      { $group: { _id: '$year', count: { $sum: 1 }, totalStudents: { $sum: '$totalStudents' } } },
      { $sort: { _id: -1 } }
    ]);
    
    // Get total students across all batches
    const totalStudentsResult = await Batch.aggregate([
      { $match: { isDeleted: false, status: 'active' } },
      { $group: { _id: null, total: { $sum: '$totalStudents' } } }
    ]);
    const totalStudents = totalStudentsResult.length > 0 ? totalStudentsResult[0].total : 0;
    
    res.json({
      totalBatches,
      activeBatches,
      totalStudents,
      departmentStats,
      yearStats
    });
  } catch (error) {
    logger.error('Batch stats error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== ASSIGN STUDENTS TO BATCH ====================
exports.assignStudentsToBatch = async (req, res) => {
  try {
    const { id } = req.params;
    const { studentIds } = req.body;
    
    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ message: 'studentIds array is required' });
    }
    
    const batch = await Batch.findOne({ 
      $or: [{ _id: id }, { batchId: id }],
      isDeleted: false 
    });
    
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }
    
    // Update all students
    const result = await User.updateMany(
      { 
        _id: { $in: studentIds },
        role: 'student',
        isDeleted: false
      },
      { $set: { batch: batch.batchId } }
    );
    
    // Update batch student count
    await batch.updateStudentCount();
    
    res.json({
      message: `${result.modifiedCount} students assigned to batch ${batch.batchId}`,
      assignedCount: result.modifiedCount
    });
  } catch (error) {
    logger.error('Assign students error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== REMOVE STUDENTS FROM BATCH ====================
exports.removeStudentsFromBatch = async (req, res) => {
  try {
    const { id } = req.params;
    const { studentIds } = req.body;
    
    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ message: 'studentIds array is required' });
    }
    
    const batch = await Batch.findOne({ 
      $or: [{ _id: id }, { batchId: id }],
      isDeleted: false 
    });
    
    if (!batch) {
      return res.status(404).json({ message: 'Batch not found' });
    }
    
    // Remove batch from students
    const result = await User.updateMany(
      { 
        _id: { $in: studentIds },
        batch: batch.batchId,
        role: 'student',
        isDeleted: false
      },
      { $unset: { batch: '' } }
    );
    
    // Update batch student count
    await batch.updateStudentCount();
    
    res.json({
      message: `${result.modifiedCount} students removed from batch ${batch.batchId}`,
      removedCount: result.modifiedCount
    });
  } catch (error) {
    logger.error('Remove students error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== GET DEPARTMENTS LIST ====================
exports.getDepartments = async (req, res) => {
  try {
    // Get unique departments from batches
    const departments = await Batch.distinct('department', { isDeleted: false });
    
    res.json({ departments: departments.sort() });
  } catch (error) {
    logger.error('Get departments error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ==================== BULK CREATE BATCHES ====================
exports.bulkCreateBatches = async (req, res) => {
  try {
    const { batches } = req.body;
    
    if (!batches || !Array.isArray(batches) || batches.length === 0) {
      return res.status(400).json({ message: 'batches array is required' });
    }
    
    const created = [];
    const errors = [];
    
    for (const batchData of batches) {
      try {
        // Check if batch already exists
        const existingBatch = await Batch.findOne({ batchId: batchData.batchId, isDeleted: false });
        if (existingBatch) {
          errors.push({ batchId: batchData.batchId, error: 'Batch already exists' });
          continue;
        }
        
        const batch = await Batch.create(batchData);
        await batch.updateStudentCount();
        created.push(batch);
      } catch (err) {
        errors.push({ batchId: batchData.batchId, error: err.message });
      }
    }
    
    res.json({
      message: `${created.length} batches created successfully`,
      created,
      errors
    });
  } catch (error) {
    logger.error('Bulk create batches error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

module.exports = exports;
