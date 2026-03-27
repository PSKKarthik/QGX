const express = require('express');
const http = require('http');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
require('dotenv').config();
const validateEnv = require('./config/validateEnv');
validateEnv();
const logger = require('./config/logger');

const connectDB = require('./config/database');
const socketModule = require('./socket');

// Initialize Express
const app = express();
const httpServer = http.createServer(app);

// Connect to MongoDB
connectDB();

// ==================== CORE MIDDLEWARE (NO ROUTING YET) ====================
// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      // 'unsafe-inline' required for the inline <script> blocks used across all pages
      scriptSrc:   ["'self'", "'unsafe-inline'"],
      styleSrc:    ["'self'", 'https:', "'unsafe-inline'"],
      imgSrc:      ["'self'", 'data:', 'blob:'],
      fontSrc:     ["'self'", 'https:', 'data:'],
      // Allow same-origin fetch calls and WebSocket connections (socket.io)
      connectSrc:  ["'self'", 'ws:', 'wss:'],
      objectSrc:   ["'none'"],
      frameAncestors: ["'self'"],
      baseUri:     ["'self'"],
      formAction:  ["'self'"],
    },
  },
}));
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

// CORS - must come before rate limiting so 429 responses include CORS headers
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map(o => o.trim());

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. mobile apps, curl)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: origin ${origin} not allowed`));
    }
  },
  credentials: true,
}));

// Rate limiting - prevent abuse
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // Limit each IP to 500 requests per windowMs (more lenient for development)
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    const resetMs = req.rateLimit.resetDate?.getTime() ?? Date.now();
    res.status(429).json({
      message: 'Too many requests from this IP, please try again later.',
      retryAfter: Math.ceil(resetMs / 1000)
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
    const resetMs = req.rateLimit.resetDate?.getTime() ?? Date.now();
    res.status(429).json({
      message: 'Too many authentication attempts, please try again later.',
      retryAfter: Math.ceil(resetMs / 1000)
    });
  }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/admin-login', authLimiter);
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/register', authLimiter);
app.use('/api/v1/auth/admin-login', authLimiter);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// CSRF defence-in-depth: require X-Requested-With on state-changing requests
const csrfGuard = require('./middleware/csrf');
app.use('/api/', csrfGuard);

// HTTP request logging (skip in test to keep output clean)
if (process.env.NODE_ENV !== 'test') {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const ms = Date.now() - start;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'debug';
      logger[level](`${req.method} ${req.path} ${res.statusCode} ${ms}ms`, { ip: req.ip });
    });
    next();
  });
}

// ==================== API ROUTES - MUST BE FIRST ====================
// Health check (unversioned — works for all clients)
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'QGX Backend is running', version: 'v1' });
});

// ── v1 Router ────────────────────────────────────────────────────────────────
// All application routes live here.  Mount at /api/v1 (canonical) and keep
// /api as a deprecated alias so existing clients keep working.
const v1Router = express.Router();

// ObjectId param validation — runs whenever a route with a named ID param matches
const { registerParamValidation } = require('./middleware/validateObjectId');
registerParamValidation(v1Router);

console.log('📍 Loading API v1 routes...');
v1Router.use('/auth',          require('./routes/auth'));        console.log('✓ Auth');
v1Router.use('/admin',         require('./routes/admin'));       console.log('✓ Admin');
v1Router.use('/batches',       require('./routes/batch'));       console.log('✓ Batches');
v1Router.use('/announcements', require('./routes/announcements')); console.log('✓ Announcements');
v1Router.use('/courses',       require('./routes/courses'));     console.log('✓ Courses');
const assignmentRouter = require('./routes/assignments');
v1Router.use('/assignments',   assignmentRouter);               console.log('✓ Assignments');
v1Router.use('/queries',       require('./routes/queries'));     console.log('✓ Queries');
v1Router.use('/timetable',     require('./routes/timetable'));   console.log('✓ Timetable');
v1Router.use('/attendance',    require('./routes/attendance'));  console.log('✓ Attendance');
v1Router.use('/feedback',      require('./routes/feedback'));    console.log('✓ Feedback');
v1Router.use('/badges',        require('./routes/badges'));      console.log('✓ Badges');
v1Router.use('/analytics',     require('./routes/analytics'));   console.log('✓ Analytics');
v1Router.use('/notifications', require('./routes/notifications')); console.log('✓ Notifications');
v1Router.use('/messages',      require('./routes/messages'));    console.log('✓ Messages');
v1Router.use('/push',          require('./routes/push'));        console.log('✓ Push');
v1Router.use('/tests',         require('./routes/tests'));       console.log('✓ Tests');
v1Router.use('/questions',     require('./routes/questions'));   console.log('✓ Questions');
v1Router.use('/attempts',      require('./routes/attempts'));    console.log('✓ Attempts');
v1Router.use('/progress',      require('./routes/progress'));    console.log('✓ Progress');
v1Router.use('/grading',       require('./routes/grading'));     console.log('✓ Grading');
v1Router.use('/anticheat',     require('./routes/antiCheat'));   console.log('✓ Anti-Cheat');
v1Router.use('/leaderboard',   require('./routes/leaderboard')); console.log('✓ Leaderboard');
v1Router.use('/ai',            require('./routes/ai'));          console.log('✓ AI');

// Canonical versioned path
app.use('/api/v1', v1Router);

// Deprecated alias — keeps old /api/ clients working, warns in server logs
app.use('/api', (req, res, next) => {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(`[DEPRECATED] Unversioned path used: ${req.method} /api${req.path} — update client to /api/v1`);
  }
  next();
}, v1Router);

// ── Swagger API Docs ─────────────────────────────────────────────────────────
const swaggerUi   = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: 'QGX API Docs',
  customCss: '.swagger-ui .topbar { background-color: #0f172a; }',
}));
app.get('/api/docs.json', (req, res) => res.json(swaggerSpec));
console.log('✓ Swagger docs at /api/docs');

// ==================== STATIC FILES (AFTER API ROUTES) ====================
// Cache strategy:
//  - HTML files: no-cache (always revalidate so navigation picks up deploys immediately)
//  - CSS / JS / images / fonts: 1-year immutable (fingerprinted assets)
//  - Uploads: 1-day cache (user-uploaded content may change)
const frontendPath = path.resolve(__dirname, '..', 'frontend');
console.log('Serving frontend from:', frontendPath);

// HTML — must revalidate on every request
// Mount at both '/' (root) and '/frontend' so HTML paths like /frontend/js/core.js work
app.use('/frontend', express.static(frontendPath, {
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (/\.(css|js|mjs)$/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (/\.(png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|eot)$/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));
app.use(express.static(frontendPath, {
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
      // Service worker and manifest must never be cached — browsers need fresh copies
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (/\.(css|js|mjs)$/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (/\.(png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|eot)$/.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Serve uploaded files — short cache (content can change)
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  etag: true,
  lastModified: true,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day
  }
}));

// ==================== GLOBAL ERROR HANDLER ====================
// Must be 4-argument middleware — catches any next(err) or thrown error
app.use((err, req, res, next) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack, path: req.path });
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ message: err.message || 'Internal server error' });
});

// ==================== 404 HANDLER ====================
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// ==================== START SERVER ====================
const PORT = process.env.PORT || 5000;

// Initialize socket.io
socketModule.init(httpServer);

httpServer.listen(PORT, () => {
  logger.info('QGX Backend Server started', {
    port: PORT,
    env: process.env.NODE_ENV || 'development',
    url: `http://localhost:${PORT}`,
  });

  // Start trending score recalculation every 30 minutes
  const { recalculateTrending } = require('./controllers/queryController');
  setInterval(() => recalculateTrending().catch(err => logger.error('Trending cron unhandled error', { error: err.message })), 30 * 60 * 1000);
  logger.info('Trending cron started (every 30min)');

  // Start timetable cron jobs
  const { startClassReminderCron, startAutoArchiveCron, startTestSchedulerCron, startAssignmentDeadlineCron } = require('./jobs/timetableCron');
  startClassReminderCron();
  startAutoArchiveCron();
  startTestSchedulerCron();
  startAssignmentDeadlineCron();
});
