const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
require('dotenv').config();

const connectDB = require('./config/database');

// Initialize Express
const app = express();

// Connect to MongoDB
connectDB();

// ==================== CORE MIDDLEWARE (NO ROUTING YET) ====================
// Compression middleware - compress all responses
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6 // Compression level (0-9, 6 is default)
}));

// Rate limiting - prevent abuse
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // Limit each IP to 500 requests per windowMs (more lenient for development)
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      message: 'Too many requests from this IP, please try again later.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000)
    });
  }
});

// Apply rate limiting to all routes
app.use('/api/', limiter);

// Stricter rate limit for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50, // 50 attempts per 15 minutes (more lenient for development)
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      message: 'Too many authentication attempts, please try again later.',
      retryAfter: Math.ceil(req.rateLimit.resetTime / 1000)
    });
  }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ==================== API ROUTES - MUST BE FIRST ====================
// Health check endpoint (before routers)
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'QGX Backend is running' });
});

// Register API routers
console.log('📍 Loading API routes...');
app.use('/api/auth', require('./routes/auth'));
console.log('✓ Auth');
app.use('/api/admin', require('./routes/admin'));
console.log('✓ Admin');
app.use('/api/batches', require('./routes/batch'));
console.log('✓ Batches');
app.use('/api/announcements', require('./routes/announcements'));
console.log('✓ Announcements');
app.use('/api/courses', require('./routes/courses'));
console.log('✓ Courses');
const assignmentRouter = require('./routes/assignments');
console.log('✓ Assignments router loaded, type:', typeof assignmentRouter);
app.use('/api/assignments', assignmentRouter);
console.log('✓ Assignments registered');
app.use('/api/queries', require('./routes/queries'));
console.log('✓ Queries');
app.use('/api/timetable', require('./routes/timetable'));
console.log('✓ Timetable');
app.use('/api/attendance', require('./routes/attendance'));
console.log('✓ Attendance');
app.use('/api/feedback', require('./routes/feedback'));
console.log('✓ Feedback');
app.use('/api/badges', require('./routes/badges'));
console.log('✓ Badges');
app.use('/api/analytics', require('./routes/analytics'));
console.log('✓ Analytics');
app.use('/api/notifications', require('./routes/notifications'));
console.log('✓ Notifications');
app.use('/api/tests', require('./routes/tests'));
console.log('✓ Tests');
app.use('/api/questions', require('./routes/questions'));
console.log('✓ Questions');
app.use('/api/attempts', require('./routes/attempts'));
console.log('✓ Attempts');
app.use('/api/grading', require('./routes/grading'));
console.log('✓ Grading');
app.use('/api/anticheat', require('./routes/antiCheat'));
console.log('✓ Anti-Cheat');
app.use('/api/leaderboard', require('./routes/leaderboard'));
console.log('✓ Leaderboard');
app.use('/api/ai', require('./routes/ai'));
console.log('✓ AI Question Generation');

// ==================== STATIC FILES (AFTER API ROUTES) ====================
// Serve Frontend Static Files
const frontendPath = path.resolve(__dirname, '..', 'frontend');
console.log('Serving frontend from:', frontendPath);
app.use(express.static(frontendPath));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ==================== 404 HANDLER ====================
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// ==================== START SERVER ====================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`\n========================================`);
  console.log(`  QGX Backend Server`);
  console.log(`  Running on: http://localhost:${PORT}`);
  console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`========================================\n`);

  // Start trending score recalculation every 30 minutes
  const { recalculateTrending } = require('./controllers/queryController');
  setInterval(recalculateTrending, 30 * 60 * 1000);
  console.log('✓ Trending cron started (every 30min)');

  // Start timetable cron jobs
  const { startClassReminderCron, startAutoArchiveCron } = require('./jobs/timetableCron');
  startClassReminderCron();
  startAutoArchiveCron();
});
