/**
 * Assignment & Submission controller tests
 *
 * Covers: create assignment, get assignments, publish, submit,
 *         get submissions, grade submission.
 *
 * All DB calls and heavy side-effects are mocked.
 */

const request = require('supertest');
const jwt     = require('jsonwebtoken');

// ── Mock side-effect modules before importing the app ────────────────────────
jest.mock('../config/database', () => jest.fn());
jest.mock('../config/mailer',   () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));
jest.mock('../socket',          () => ({ getIO: jest.fn().mockReturnValue(null), emitToUser: jest.fn() }));
jest.mock('../models/Assignment');
jest.mock('../models/Submission');
jest.mock('../models/User');
jest.mock('../models/Course');
jest.mock('../models/AuditLog', () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock('../models/Notification', () => ({ create: jest.fn().mockResolvedValue({}) }));
// Stub out badge / XP side-effects so submission tests don't need them
jest.mock('../controllers/xpController',    () => ({ calculateXP: jest.fn().mockResolvedValue(null) }));
jest.mock('../controllers/badgeController', () => ({
  checkAndAwardBadges:  jest.fn().mockResolvedValue([]),
  awardTopOfClassBadge: jest.fn().mockResolvedValue(null),
}));
jest.mock('../controllers/notificationController', () => ({
  createNotification: jest.fn().mockResolvedValue({}),
  sendPushToUser: jest.fn().mockResolvedValue(null),
}));

const Assignment = require('../models/Assignment');
const Submission  = require('../models/Submission');
const User        = require('../models/User');

const { buildApp } = require('./helpers/testApp');
const assignmentRoutes = require('../routes/assignments');

// ── App under test ────────────────────────────────────────────────────────────
const app = buildApp({ '/api/v1/assignments': assignmentRoutes });

// ── Auth helpers ──────────────────────────────────────────────────────────────
function makeToken(payload = {}) {
  return jwt.sign(
    { id: 'user123', qgxId: 'QGX-001', role: 'student', ...payload },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

const TEACHER_TOKEN = makeToken({ id: 'teacher1', role: 'teacher' });
const STUDENT_TOKEN = makeToken({ id: 'student1', role: 'student' });
const VALID_OID     = '507f1f77bcf86cd799439011';

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

// ── Mock data ─────────────────────────────────────────────────────────────────
const mockTeacher = {
  _id: 'teacher1',
  fullName: 'Test Teacher',
  institution: 'Test Uni',
  batch: 'CSE-2024',
};

const mockAssignment = {
  _id: VALID_OID,
  title: 'Test Assignment',
  teacher: 'teacher1',
  teacherName: 'Test Teacher',
  institution: 'Test Uni',
  status: 'draft',
  isDeleted: false,
  deadline: new Date(Date.now() + 86400000), // 1 day from now
  maxAttempts: 1,
  allowResubmit: false,
  submissionTypes: ['text'],
  mcqQuestions: [],
  maxMarks: 100,
};

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/assignments — create assignment', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth token', async () => {
    const res = await request(app)
      .post('/api/v1/assignments')
      .set(CSRF)
      .send({ title: 'Hw1', deadline: new Date().toISOString(), submissionTypes: ['text'] });

    expect(res.status).toBe(401);
  });

  it('returns 403 when student tries to create', async () => {
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue(mockTeacher),
    });

    const res = await request(app)
      .post('/api/v1/assignments')
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ title: 'Hw1', deadline: new Date().toISOString(), submissionTypes: ['text'] });

    expect(res.status).toBe(403);
  });

  it('returns 422 when title is missing (validation)', async () => {
    const res = await request(app)
      .post('/api/v1/assignments')
      .set({ ...CSRF, Authorization: `Bearer ${TEACHER_TOKEN}` })
      .send({ deadline: new Date().toISOString(), submissionTypes: ['text'] });

    expect(res.status).toBe(422);
  });

  it('creates assignment and returns 201', async () => {
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue(mockTeacher),
    });
    Assignment.create = jest.fn().mockResolvedValue(mockAssignment);

    const res = await request(app)
      .post('/api/v1/assignments')
      .set({ ...CSRF, Authorization: `Bearer ${TEACHER_TOKEN}` })
      .send({
        title: 'Test Assignment',
        deadline: new Date(Date.now() + 86400000).toISOString(),
        submissionTypes: ['text'],
        maxMarks: 100,
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('assignment');
    expect(res.body.assignment.title).toBe('Test Assignment');
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/assignments/teacher/:id — get teacher assignments', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth', async () => {
    const res = await request(app).get(`/api/v1/assignments/teacher/${VALID_OID}`);
    expect(res.status).toBe(401);
  });

  it('returns assignments list', async () => {
    Assignment.countDocuments = jest.fn().mockResolvedValue(1);
    Assignment.find = jest.fn().mockReturnValue({
      sort:     function() { return this; },
      skip:     function() { return this; },
      limit:    function() { return this; },
      populate: function() { return this; },
      lean:     jest.fn().mockResolvedValue([mockAssignment]),
    });

    const res = await request(app)
      .get(`/api/v1/assignments/teacher/${VALID_OID}`)
      .set({ Authorization: `Bearer ${TEACHER_TOKEN}` });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.assignments)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/assignments/:id/publish — publish assignment', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth', async () => {
    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/publish`)
      .set(CSRF);
    expect(res.status).toBe(401);
  });

  it('returns 403 for student', async () => {
    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/publish`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(403);
  });

  it('returns 404 when assignment not found', async () => {
    Assignment.findOne = jest.fn().mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/publish`)
      .set({ ...CSRF, Authorization: `Bearer ${TEACHER_TOKEN}` });

    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/assignments/:id/submit — submit assignment', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth', async () => {
    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/submit`)
      .set(CSRF);
    expect(res.status).toBe(401);
  });

  it('returns 404 when assignment not found', async () => {
    Assignment.findById = jest.fn().mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/submit`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ textAnswer: 'My answer' });

    expect(res.status).toBe(404);
  });

  it('returns 400 when assignment not published', async () => {
    Assignment.findById = jest.fn().mockResolvedValue({ ...mockAssignment, status: 'draft' });

    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/submit`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ textAnswer: 'My answer' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not open/i);
  });

  it('creates submission and returns 201', async () => {
    Assignment.findById = jest.fn().mockResolvedValue({
      ...mockAssignment,
      status: 'published',
    });
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ _id: 'student1', fullName: 'Test Student' }),
    });
    Submission.countDocuments = jest.fn().mockResolvedValue(0);
    Submission.create = jest.fn().mockResolvedValue({
      _id: 'sub1',
      assignment: VALID_OID,
      student: 'student1',
      status: 'submitted',
    });

    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/submit`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ textAnswer: 'My answer' });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('submission');
    expect(Submission.create).toHaveBeenCalledTimes(1);
  });

  it('returns 400 when max attempts exceeded', async () => {
    Assignment.findById = jest.fn().mockResolvedValue({
      ...mockAssignment,
      status: 'published',
      maxAttempts: 1,
      allowResubmit: false,
    });
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({ _id: 'student1', fullName: 'Test Student' }),
    });
    Submission.countDocuments = jest.fn().mockResolvedValue(1); // already submitted once

    const res = await request(app)
      .post(`/api/v1/assignments/${VALID_OID}/submit`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ textAnswer: 'My second attempt' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/attempts/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/assignments/:id/submissions — get submissions (teacher)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth', async () => {
    const res = await request(app).get(`/api/v1/assignments/${VALID_OID}/submissions`);
    expect(res.status).toBe(401);
  });

  it('returns 403 for student', async () => {
    const res = await request(app)
      .get(`/api/v1/assignments/${VALID_OID}/submissions`)
      .set({ Authorization: `Bearer ${STUDENT_TOKEN}` });
    expect(res.status).toBe(403);
  });

  it('returns submissions list for teacher', async () => {
    Submission.countDocuments = jest.fn().mockResolvedValue(2);
    Submission.find = jest.fn().mockReturnValue({
      sort:     function() { return this; },
      skip:     function() { return this; },
      limit:    function() { return this; },
      populate: function() { return this; },
      lean:     jest.fn().mockResolvedValue([{ _id: 'sub1' }, { _id: 'sub2' }]),
    });

    const res = await request(app)
      .get(`/api/v1/assignments/${VALID_OID}/submissions`)
      .set({ Authorization: `Bearer ${TEACHER_TOKEN}` });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.submissions)).toBe(true);
    expect(res.body.submissions).toHaveLength(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/assignments/submissions/:id/grade — grade submission', () => {
  const SUBMISSION_OID = '507f1f77bcf86cd799439022';

  beforeEach(() => jest.clearAllMocks());

  it('returns 401 with no auth', async () => {
    const res = await request(app)
      .post(`/api/v1/assignments/submissions/${SUBMISSION_OID}/grade`)
      .set(CSRF)
      .send({ marks: 85, feedback: 'Good work' });
    expect(res.status).toBe(401);
  });

  it('returns 403 for student', async () => {
    const res = await request(app)
      .post(`/api/v1/assignments/submissions/${SUBMISSION_OID}/grade`)
      .set({ ...CSRF, Authorization: `Bearer ${STUDENT_TOKEN}` })
      .send({ marks: 85 });
    expect(res.status).toBe(403);
  });

  it('returns 404 when submission not found', async () => {
    Submission.findById = jest.fn().mockReturnValue({
      populate: jest.fn().mockResolvedValue(null),
    });

    const res = await request(app)
      .post(`/api/v1/assignments/submissions/${SUBMISSION_OID}/grade`)
      .set({ ...CSRF, Authorization: `Bearer ${TEACHER_TOKEN}` })
      .send({ marks: 85, feedback: 'Good work' });

    expect(res.status).toBe(404);
  });
});
