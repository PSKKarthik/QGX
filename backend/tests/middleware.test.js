/**
 * Middleware unit tests
 *  - validateObjectId: accepts valid / rejects invalid ObjectIds
 *  - input validation on key routes: 422 on bad body, passes on good body
 */

const request    = require('supertest');
const express    = require('express');
const cookieParser = require('cookie-parser');
const { registerParamValidation } = require('../middleware/validateObjectId');

// ── tiny test helper ───────────────────────────────────────────────────
// Uses a Router (not app.use) so param validation fires correctly
function makeApp(routerSetup) {
  const app    = express();
  const router = express.Router();

  app.use(express.json());
  app.use(cookieParser());

  registerParamValidation(router);
  routerSetup(router);
  app.use('/', router);

  return app;
}

// ────────────────────────────────────────────────────────────────────────────

describe('validateObjectId middleware', () => {
  const VALID_OID   = '507f1f77bcf86cd799439011';
  const INVALID_OID = 'not-an-object-id';

  let app;
  beforeAll(() => {
    app = makeApp((r) => {
      r.get('/api/things/:id',        (req, res) => res.json({ ok: true }));
      r.get('/api/things/:testId/x',  (req, res) => res.json({ ok: true }));
      r.get('/api/things/:name',      (req, res) => res.json({ ok: true })); // non-ID param
    });
  });

  it('passes a valid ObjectId (:id)', async () => {
    const res = await request(app).get(`/api/things/${VALID_OID}`);
    expect(res.status).toBe(200);
  });

  it('rejects an invalid ObjectId (:id) with 400', async () => {
    const res = await request(app).get(`/api/things/${INVALID_OID}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid id/i);
  });

  it('passes a valid ObjectId (:testId)', async () => {
    const res = await request(app).get(`/api/things/${VALID_OID}/x`);
    expect(res.status).toBe(200);
  });

  it('rejects an invalid :testId with 400', async () => {
    const res = await request(app).get(`/api/things/${INVALID_OID}/x`);
    expect(res.status).toBe(400);
  });
});

// ────────────────────────────────────────────────────────────────────────────

describe('Announcement input validation', () => {
  // We test the route file directly, mocking only the controller layer
  jest.mock('../config/database', () => jest.fn());
  jest.mock('../controllers/announcementController', () => ({
    create: jest.fn((req, res) => res.status(201).json({ ok: true })),
    update: jest.fn((req, res) => res.json({ ok: true })),
    getAll: jest.fn((req, res) => res.json([])),
    getMine: jest.fn((req, res) => res.json([])),
    getPendingAcknowledge: jest.fn((req, res) => res.json([])),
    remove: jest.fn((req, res) => res.json({ ok: true })),
    markSeen: jest.fn((req, res) => res.json({ ok: true })),
    acknowledge: jest.fn((req, res) => res.json({ ok: true })),
  }));

  jest.mock('../middleware/auth', () => ({
    authGuard: (req, res, next) => {
      req.user = { id: 'u1', role: 'teacher' };
      next();
    },
    roleGuard: (...roles) => (req, res, next) => next(),
  }));

  const annRoutes = require('../routes/announcements');
  let app;
  beforeAll(() => {
    app = makeApp((r) => r.use('/api/v1/announcements', annRoutes));
  });

  it('returns 422 when title is missing', async () => {
    const res = await request(app)
      .post('/api/v1/announcements')
      .send({ content: 'Some content' });
    expect(res.status).toBe(422);
  });

  it('returns 422 when content is missing', async () => {
    const res = await request(app)
      .post('/api/v1/announcements')
      .send({ title: 'Hello' });
    expect(res.status).toBe(422);
  });

  it('returns 422 for invalid targetAudience value', async () => {
    const res = await request(app)
      .post('/api/v1/announcements')
      .send({ title: 'T', content: 'C', targetAudience: 'aliens' });
    expect(res.status).toBe(422);
  });

  it('passes with valid body', async () => {
    const res = await request(app)
      .post('/api/v1/announcements')
      .send({ title: 'Test', content: 'Content here', targetAudience: 'all', priority: 'normal' });
    expect(res.status).toBe(201);
  });
});

// ────────────────────────────────────────────────────────────────────────────

describe('Test creation input validation', () => {
  jest.mock('../config/database', () => jest.fn());
  jest.mock('../controllers/testController', () => ({
    createTest:         jest.fn((req, res) => res.status(201).json({ ok: true })),
    getTeacherTests:    jest.fn((req, res) => res.json([])),
    getTestById:        jest.fn((req, res) => res.json({})),
    updateTest:         jest.fn((req, res) => res.json({ ok: true })),
    deleteTest:         jest.fn((req, res) => res.json({ ok: true })),
    activateTest:       jest.fn((req, res) => res.json({ ok: true })),
    deactivateTest:     jest.fn((req, res) => res.json({ ok: true })),
    getAvailableTests:  jest.fn((req, res) => res.json([])),
    checkTestCode:      jest.fn((req, res) => res.json({ ok: true })),
    getTestStats:       jest.fn((req, res) => res.json({})),
    getActiveStudents:  jest.fn((req, res) => res.json([])),
    getAllTestsAdmin:    jest.fn((req, res) => res.json([])),
  }));

  jest.mock('../middleware/auth', () => ({
    authGuard: (req, res, next) => {
      req.user = { id: 'u1', role: 'teacher' };
      next();
    },
    roleGuard: (...roles) => (req, res, next) => next(),
  }));

  const testRoutes = require('../routes/tests');
  let app;
  beforeAll(() => {
    app = makeApp((r) => r.use('/api/v1/tests', testRoutes));
  });

  it('returns 422 when testName is missing', async () => {
    const res = await request(app)
      .post('/api/v1/tests/create')
      .send({ duration: 60, totalMarks: 100 });
    expect(res.status).toBe(422);
  });

  it('returns 422 when duration is not a positive integer', async () => {
    const res = await request(app)
      .post('/api/v1/tests/create')
      .send({ testName: 'Mid-term', duration: -5, totalMarks: 100 });
    expect(res.status).toBe(422);
  });

  it('returns 422 when totalMarks is missing', async () => {
    const res = await request(app)
      .post('/api/v1/tests/create')
      .send({ testName: 'Mid-term', duration: 60 });
    expect(res.status).toBe(422);
  });

  it('passes with a valid test creation body', async () => {
    const res = await request(app)
      .post('/api/v1/tests/create')
      .send({ testName: 'Mid-term Exam', duration: 90, totalMarks: 100 });
    expect(res.status).toBe(201);
  });
});
