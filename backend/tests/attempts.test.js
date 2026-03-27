/**
 * Attempt & Leaderboard controller tests
 *
 * Covers: startAttempt (guards, test status, availability, duplicate, limit),
 *         getXPLeaderboard, getStudentXPBreakdown (ownership guard),
 *         getAllMyAttempts.
 *
 * All DB calls are mocked — no real MongoDB needed.
 */

const request = require('supertest');
const jwt     = require('jsonwebtoken');

// ── Mock side-effect modules ──────────────────────────────────────────────────
jest.mock('../config/database', () => jest.fn());
jest.mock('../config/mailer',   () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));
jest.mock('../socket',          () => ({ getIO: jest.fn().mockReturnValue(null), emitToUser: jest.fn() }));
jest.mock('../models/Attempt');
jest.mock('../models/Test');
jest.mock('../models/Question');
jest.mock('../models/User');
jest.mock('../models/Counter', () => ({
  findOneAndUpdate: jest.fn().mockResolvedValue({ seq: 1 }),
}));
jest.mock('../models/AuditLog',        () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock('../models/Notification',    () => ({ create: jest.fn().mockResolvedValue({}), createNotification: jest.fn().mockResolvedValue({}) }));
jest.mock('../controllers/xpController',    () => ({ calculateXP: jest.fn().mockResolvedValue(null) }));
jest.mock('../controllers/badgeController', () => ({
  checkAndAwardBadges:  jest.fn().mockResolvedValue([]),
  awardTopOfClassBadge: jest.fn().mockResolvedValue(null),
}));
jest.mock('../controllers/notificationController', () => ({
  createNotification: jest.fn().mockResolvedValue({}),
  sendPushToUser: jest.fn().mockResolvedValue(null),
}));

const Attempt  = require('../models/Attempt');
const Test     = require('../models/Test');
const User     = require('../models/User');

const { buildApp } = require('./helpers/testApp');
const attemptRoutes     = require('../routes/attempts');
const leaderboardRoutes = require('../routes/leaderboard');

const app = buildApp({
  '/api/v1/attempts':     attemptRoutes,
  '/api/v1/leaderboard':  leaderboardRoutes,
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeToken(payload = {}) {
  return jwt.sign(
    { id: 'user123', qgxId: 'QGX-001', role: 'student', ...payload },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

const STUDENT_TOKEN = makeToken({ id: 'student1', role: 'student' });
const TEACHER_TOKEN = makeToken({ id: 'teacher1', role: 'teacher' });
const VALID_OID     = '507f1f77bcf86cd799439011';
const ATTEMPT_OID   = '507f1f77bcf86cd799439022';

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

const mockTest = {
  _id: VALID_OID,
  status: 'active',
  availableFrom: new Date(Date.now() - 3600000),  // 1 hr ago
  availableTill:  new Date(Date.now() + 3600000),  // 1 hr ahead
  maxAttempts: 2,
  questions: [],
  ghostQuestions: [],
  canStudentAccess: jest.fn().mockReturnValue(true),
};

const mockStudent = {
  _id: 'student1',
  qgxId: 'QGX-S-001',
  fullName: 'Test Student',
  batch: 'CSE-2024',
  role: 'student',
  xp: 500,
};

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/attempts/tests/:testId/start — start attempt', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset canStudentAccess mock on fresh mockTest each time
    Test.findById = jest.fn().mockResolvedValue({ ...mockTest, canStudentAccess: jest.fn().mockReturnValue(true) });
    User.findById = jest.fn().mockResolvedValue(mockStudent);
    Attempt.findOne       = jest.fn().mockResolvedValue(null); // no existing attempt
    Attempt.countDocuments = jest.fn().mockResolvedValue(0);  // no previous attempts
  });

  it('returns 401 without auth token', async () => {
    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set(CSRF);
    expect(res.status).toBe(401);
  });

  it('returns 403 when teacher tries to start attempt', async () => {
    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${TEACHER_TOKEN}` });
    expect(res.status).toBe(403);
  });

  it('returns 404 when test not found', async () => {
    Test.findById = jest.fn().mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(404);
  });

  it('returns 400 when test is not active', async () => {
    Test.findById = jest.fn().mockResolvedValue({ ...mockTest, status: 'draft', canStudentAccess: jest.fn().mockReturnValue(true) });

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not active/i);
  });

  it('returns 400 when test window has not started', async () => {
    Test.findById = jest.fn().mockResolvedValue({
      ...mockTest,
      availableFrom: new Date(Date.now() + 3600000), // future
      availableTill:  new Date(Date.now() + 7200000),
      canStudentAccess: jest.fn().mockReturnValue(true),
    });

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not available/i);
  });

  it('returns 403 when student has no access to the test', async () => {
    Test.findById = jest.fn().mockResolvedValue({ ...mockTest, canStudentAccess: jest.fn().mockReturnValue(false) });

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(403);
  });

  it('returns 400 when in-progress attempt already exists', async () => {
    Attempt.findOne = jest.fn().mockResolvedValue({ _id: ATTEMPT_OID }); // existing

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/in-progress/i);
  });

  it('returns 400 when max attempts exhausted', async () => {
    Attempt.countDocuments = jest.fn().mockResolvedValue(2); // already at max

    const res = await request(app)
      .post(`/api/v1/attempts/tests/${VALID_OID}/start`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/exhausted/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/attempts/my-attempts — get all my attempts', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/attempts/my-attempts');
    expect(res.status).toBe(401);
  });

  it('returns 403 for teacher', async () => {
    const res = await request(app)
      .get('/api/v1/attempts/my-attempts')
      .set({ Authorization: `Bearer ${TEACHER_TOKEN}` });
    expect(res.status).toBe(403);
  });

  it('returns attempts list for student', async () => {
    Attempt.find = jest.fn().mockReturnValue({
      populate: function() { return this; },
      sort:     function() { return this; },
      lean:     jest.fn().mockResolvedValue([{ _id: ATTEMPT_OID, testId: { testName: 'Math Test' }, score: 80, submittedAt: new Date() }]),
    });

    const res = await request(app)
      .get('/api/v1/attempts/my-attempts')
      .set({ Authorization: `Bearer ${STUDENT_TOKEN}` });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.attempts)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/leaderboard/xp — XP leaderboard', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/leaderboard/xp');
    expect(res.status).toBe(401);
  });

  it('returns leaderboard with ranks', async () => {
    User.find = jest.fn().mockReturnValue({
      select: function() { return this; },
      sort:   function() { return this; },
      limit:  function() { return this; },
      lean:   jest.fn().mockResolvedValue([
        { _id: 'u1', fullName: 'Alice',  qgxId: 'QGX-S-001', batch: 'CSE-A', xp: 1200 },
        { _id: 'u2', fullName: 'Bob',    qgxId: 'QGX-S-002', batch: 'CSE-A', xp: 950 },
        { _id: 'u3', fullName: 'Carol',  qgxId: 'QGX-S-003', batch: 'CSE-B', xp: 800 },
      ]),
    });

    const res = await request(app)
      .get('/api/v1/leaderboard/xp')
      .set({ Authorization: `Bearer ${STUDENT_TOKEN}` });

    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toHaveLength(3);
    expect(res.body.leaderboard[0].rank).toBe(1);
    expect(res.body.leaderboard[0].totalXP).toBe(1200);
    expect(res.body.leaderboard[1].rank).toBe(2);
  });

  it('filters by batch when query param provided', async () => {
    User.find = jest.fn().mockReturnValue({
      select: function() { return this; },
      sort:   function() { return this; },
      limit:  function() { return this; },
      lean:   jest.fn().mockResolvedValue([
        { _id: 'u1', fullName: 'Alice', qgxId: 'QGX-S-001', batch: 'CSE-A', xp: 1200 },
      ]),
    });

    const res = await request(app)
      .get('/api/v1/leaderboard/xp?batch=CSE-A')
      .set({ Authorization: `Bearer ${STUDENT_TOKEN}` });

    expect(res.status).toBe(200);
    // Verify that User.find was called with batch filter
    const callArg = User.find.mock.calls[0][0];
    expect(callArg).toMatchObject({ batch: 'CSE-A' });
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/leaderboard/students/:studentId/xp — XP breakdown', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 without auth', async () => {
    const res = await request(app).get(`/api/v1/leaderboard/students/${VALID_OID}/xp`);
    expect(res.status).toBe(401);
  });

  it('returns 403 when student views another student\'s breakdown', async () => {
    const OTHER_OID = '507f1f77bcf86cd799439099';
    // student1 tries to view OTHER_OID's breakdown
    const res = await request(app)
      .get(`/api/v1/leaderboard/students/${OTHER_OID}/xp`)
      .set({ Authorization: `Bearer ${STUDENT_TOKEN}` }); // student1 id != OTHER_OID
    expect(res.status).toBe(403);
  });

  it('returns 404 when student not found', async () => {
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    });

    const res = await request(app)
      .get(`/api/v1/leaderboard/students/${VALID_OID}/xp`)
      .set({ Authorization: `Bearer ${TEACHER_TOKEN}` }); // teacher can view anyone's

    expect(res.status).toBe(404);
  });
});
