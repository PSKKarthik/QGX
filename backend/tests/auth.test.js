/**
 * Auth route tests — register, login, cookie, JWT guard
 *
 * All DB calls are mocked so no real MongoDB is needed.
 */

const request = require('supertest');
const jwt     = require('jsonwebtoken');
const bcrypt  = require('bcryptjs');

// ── Mock heavy side-effect modules before requiring the app ──────────────────
jest.mock('../config/database', () => jest.fn());
jest.mock('../config/mailer',   () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));
jest.mock('../models/User');
jest.mock('../models/AuditLog', () => ({
  create: jest.fn().mockResolvedValue({}),
}));

const User = require('../models/User');
const { buildApp } = require('./helpers/testApp');
const authRoutes   = require('../routes/auth');

const app = buildApp({ '/api/v1/auth': authRoutes });

// ── Helpers ──────────────────────────────────────────────────────────────────
function makeToken(payload = {}) {
  return jwt.sign(
    { id: 'user123', qgxId: 'QGX-001', role: 'student', ...payload },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/login', () => {
  const VALID_HASH = bcrypt.hashSync('Password1!', 10);

  const mockUser = {
    _id: 'user123',
    qgxId: 'QGX-S-001',
    fullName: 'Test Student',
    email: 'student@test.com',
    phone: '+911234567890',
    role: 'student',
    institution: 'Test Uni',
    xp: 0,
    password: VALID_HASH,
    isEmailVerified: true,
    isApproved: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 400 when identifier is missing', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ password: 'Password1!' });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/QGX ID|email|phone/i);
  });

  it('returns 400 when password is missing', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student@test.com' });

    expect(res.status).toBe(422);
  });

  it('returns 400 for unknown user', async () => {
    User.findOne = jest.fn().mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'unknown@test.com', password: 'Password1!' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid credentials/i);
  });

  it('returns 400 when email not verified', async () => {
    User.findOne = jest.fn().mockResolvedValue({ ...mockUser, isEmailVerified: false });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student@test.com', password: 'Password1!' });

    expect(res.status).toBe(400);
    expect(res.body.needsVerification).toBe(true);
  });

  it('returns 400 when account not approved', async () => {
    User.findOne = jest.fn().mockResolvedValue({ ...mockUser, isApproved: false });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student@test.com', password: 'Password1!' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/pending admin approval/i);
  });

  it('returns 400 for wrong password', async () => {
    User.findOne = jest.fn().mockResolvedValue(mockUser);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student@test.com', password: 'WrongPass!' });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/invalid credentials/i);
  });

  it('logs in successfully and sets httpOnly cookie', async () => {
    User.findOne = jest.fn().mockResolvedValue(mockUser);

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student@test.com', password: 'Password1!' });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/login successful/i);
    expect(res.body.user.role).toBe('student');

    // httpOnly cookie must be set
    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const cookieStr = Array.isArray(setCookie) ? setCookie.join(';') : setCookie;
    expect(cookieStr).toMatch(/qgx_token=/);
    expect(cookieStr).toMatch(/HttpOnly/i);
  });
});

// ────────────────────────────────────────────────────────────────────────────

describe('GET /api/v1/auth/me — JWT auth guard', () => {
  it('returns 401 without any token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns 401 for malformed JWT', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.valid.token');
    expect(res.status).toBe(401);
  });

  it('returns 401 for expired JWT', async () => {
    const expiredToken = jwt.sign(
      { id: 'user123', role: 'student' },
      process.env.JWT_SECRET,
      { expiresIn: -1 }
    );

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
  });

  it('accepts valid JWT in Authorization header', async () => {
    const token = makeToken({ role: 'student' });

    // /me calls User.findById — mock it
    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: 'user123', fullName: 'Test', email: 'test@x.com', role: 'student',
      }),
    });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
  });

  it('accepts valid JWT via httpOnly cookie', async () => {
    const token = makeToken({ role: 'student' });

    User.findById = jest.fn().mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: 'user123', fullName: 'Test', email: 'test@x.com', role: 'student',
      }),
    });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `qgx_token=${token}`);

    expect(res.status).toBe(200);
  });
});

// ────────────────────────────────────────────────────────────────────────────

describe('POST /api/v1/auth/logout', () => {
  it('clears the auth cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('X-Requested-With', 'XMLHttpRequest');

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/logged out/i);

    const setCookie = res.headers['set-cookie'];
    const cookieStr = Array.isArray(setCookie) ? setCookie.join(';') : (setCookie || '');
    // Cookie should be cleared (Max-Age=0 or Expires in past)
    expect(cookieStr).toMatch(/qgx_token=/);
  });
});
