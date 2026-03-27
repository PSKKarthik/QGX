const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

// Map file extensions to material type enum values
const EXTENSION_TYPE_MAP = {
  '.pdf': 'pdf',
  '.ppt': 'ppt', '.pptx': 'ppt',
  '.doc': 'doc', '.docx': 'doc',
  '.xls': 'xls', '.xlsx': 'xls',
  '.txt': 'txt',
  '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image', '.webp': 'image',
  '.py': 'code', '.js': 'code', '.java': 'code', '.c': 'code', '.cpp': 'code',
  '.html': 'code', '.css': 'code', '.json': 'code', '.xml': 'code',
  '.zip': 'other', '.rar': 'other',
};

const ALLOWED_EXTENSIONS = Object.keys(EXTENSION_TYPE_MAP);

function ensureUploadDir(courseId) {
  const dir = path.join(__dirname, '..', 'uploads', 'courses', courseId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = ensureUploadDir(req.params.courseId);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uuid = crypto.randomUUID();
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuid}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_EXTENSIONS.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`File type "${ext}" is not allowed.`), false);
  }
}

const uploadMaterial = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

function getMaterialType(originalname) {
  const ext = path.extname(originalname).toLowerCase();
  return EXTENSION_TYPE_MAP[ext] || 'other';
}

// ===================== SUBMISSION FILE UPLOAD =====================
const submissionStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const assignmentId = req.params.id || 'misc';
    const dir = path.join(__dirname, '..', 'uploads', 'submissions', assignmentId);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uuid = crypto.randomUUID();
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuid}${ext}`);
  },
});

const submissionUpload = multer({
  storage: submissionStorage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

// ===================== COURSE THUMBNAIL UPLOAD =====================
const THUMBNAIL_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

const thumbnailStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '..', 'uploads', 'thumbnails');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uuid = crypto.randomUUID();
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `thumb_${uuid}${ext}`);
  },
});

function thumbnailFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (THUMBNAIL_EXTENSIONS.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (jpg, png, webp, gif) are allowed for thumbnails.'), false);
  }
}

const thumbnailUpload = multer({
  storage: thumbnailStorage,
  fileFilter: thumbnailFilter,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max
});

module.exports = { uploadMaterial, submissionUpload, getMaterialType, thumbnailUpload };
