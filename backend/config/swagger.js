/**
 * QGX — OpenAPI 3.0 Swagger Configuration
 * Accessible at: GET /api/docs
 */

const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'QGX LMS API',
      version: '1.0.0',
      description: `
**QGX Learning Management System — REST API v1**

All endpoints are prefixed with \`/api/v1\`. The legacy \`/api\` prefix is also accepted for backward compatibility (deprecated).

### Authentication
Most endpoints require a Bearer JWT token obtained from \`POST /auth/login\` or \`POST /auth/admin-login\`.  
Pass the token in the \`Authorization\` header:  
\`\`\`
Authorization: Bearer <token>
\`\`\`

### Roles
| Role    | Access Level |
|---------|-------------|
| student | Own data, tests, courses |
| teacher | Manage courses, tests, grading |
| admin   | Full platform access |
      `,
      contact: {
        name: 'QGX Support',
        email: process.env.EMAIL_USER || 'admin@qgx.app',
      },
    },
    servers: [
      {
        url: '/api/v1',
        description: 'Current version (v1)',
      },
      {
        url: '/api',
        description: 'Deprecated alias — use /api/v1',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'Unauthorized' },
          },
        },
        User: {
          type: 'object',
          properties: {
            _id:         { type: 'string' },
            qgxId:       { type: 'string', example: 'QGX-1001' },
            fullName:    { type: 'string', example: 'Jane Doe' },
            email:       { type: 'string', format: 'email' },
            phone:       { type: 'string', example: '+919876543210' },
            role:        { type: 'string', enum: ['student', 'teacher', 'admin'] },
            institution: { type: 'string' },
            batch:       { type: 'string' },
            isApproved:  { type: 'boolean' },
            isVerified:  { type: 'boolean' },
          },
        },
        Course: {
          type: 'object',
          properties: {
            _id:         { type: 'string' },
            title:       { type: 'string' },
            description: { type: 'string' },
            teacher:     { type: 'string', description: 'Teacher user _id' },
            materials:   { type: 'array', items: { type: 'object' } },
          },
        },
        Test: {
          type: 'object',
          properties: {
            _id:           { type: 'string' },
            title:         { type: 'string' },
            status:        { type: 'string', enum: ['draft', 'active', 'closed'] },
            duration:      { type: 'integer', description: 'Minutes' },
            totalMarks:    { type: 'integer' },
            availableFrom: { type: 'string', format: 'date-time' },
            availableTill: { type: 'string', format: 'date-time' },
          },
        },
        Attempt: {
          type: 'object',
          properties: {
            _id:           { type: 'string' },
            attemptId:     { type: 'string' },
            testId:        { type: 'string' },
            studentId:     { type: 'string' },
            startedAt:     { type: 'string', format: 'date-time' },
            submittedAt:   { type: 'string', format: 'date-time', nullable: true },
            score:         { type: 'number' },
          },
        },
        Question: {
          type: 'object',
          properties: {
            _id:         { type: 'string' },
            testId:      { type: 'string' },
            type:        { type: 'string', enum: ['mcq', 'msq', 'coding', 'short'] },
            text:        { type: 'string' },
            marks:       { type: 'integer' },
            options:     { type: 'object' },
            correctAnswer: { type: 'string' },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
    tags: [
      { name: 'Auth',          description: 'Registration, login, OTP, password reset' },
      { name: 'Users',         description: 'User profile management' },
      { name: 'Admin',         description: 'Admin user management and audit logs' },
      { name: 'Courses',       description: 'Course creation, enrollment, materials' },
      { name: 'Tests',         description: 'Test creation and management' },
      { name: 'Questions',     description: 'Question bank' },
      { name: 'Attempts',      description: 'Student test attempts' },
      { name: 'Grading',       description: 'Manual grading dashboard' },
      { name: 'Anti-Cheat',    description: 'Anti-cheat reports and alerts' },
      { name: 'Assignments',   description: 'Assignment submission and grading' },
      { name: 'Announcements', description: 'Platform-wide announcements' },
      { name: 'Timetable',     description: 'Class schedule management' },
      { name: 'Attendance',    description: 'Student attendance tracking' },
      { name: 'Badges',        description: 'Achievement badges' },
      { name: 'Leaderboard',   description: 'Student rankings' },
      { name: 'Messages',      description: 'Direct messages' },
      { name: 'Forum',         description: 'Q&A queries and answers' },
      { name: 'Feedback',      description: 'Course and teacher feedback' },
      { name: 'Analytics',     description: 'Platform analytics' },
      { name: 'Notifications', description: 'In-app notifications' },
      { name: 'Push',          description: 'Web push subscription management' },
      { name: 'Progress',      description: 'Course progress tracking' },
      { name: 'AI',            description: 'AI-powered question generation' },
      { name: 'Batches',       description: 'Student batch management' },
    ],
    paths: {
      // ── AUTH ─────────────────────────────────────────────────
      '/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register a new user',
          security: [],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['fullName','email','phone','password','role','institution'], properties: { fullName: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, password: { type: 'string' }, role: { type: 'string', enum: ['student','teacher'] }, institution: { type: 'string' }, batch: { type: 'string' }, phoneVerifiedToken: { type: 'string' } } } } },
          },
          responses: { 201: { description: 'Registered — awaiting email verification' }, 400: { description: 'Validation error' } },
        },
      },
      '/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Login (student or teacher)',
          security: [],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['identifier','password'], properties: { identifier: { type: 'string', description: 'Email, phone, or QGX ID' }, password: { type: 'string' } } } } },
          },
          responses: { 200: { description: 'JWT token returned' }, 400: { description: 'Invalid credentials' }, 403: { description: 'Account not verified or not approved' } },
        },
      },
      '/auth/admin-login': {
        post: {
          tags: ['Auth'],
          summary: 'Admin login',
          security: [],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['username','password'], properties: { username: { type: 'string' }, password: { type: 'string' } } } } },
          },
          responses: { 200: { description: 'Admin JWT returned' }, 400: { description: 'Invalid credentials' } },
        },
      },
      '/auth/verify-email': {
        post: {
          tags: ['Auth'], summary: 'Verify email with OTP', security: [],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { userId: { type: 'string' }, otp: { type: 'string' } } } } } },
          responses: { 200: { description: 'Email verified' }, 400: { description: 'Invalid OTP' } },
        },
      },
      '/auth/resend-otp': {
        post: {
          tags: ['Auth'], summary: 'Resend email OTP', security: [],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { userId: { type: 'string' } } } } } },
          responses: { 200: { description: 'OTP sent' } },
        },
      },
      '/auth/send-phone-otp': {
        post: {
          tags: ['Auth'], summary: 'Send phone verification OTP', security: [],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { email: { type: 'string' }, phone: { type: 'string' } } } } } },
          responses: { 200: { description: 'OTP sent to email' } },
        },
      },
      '/auth/forgot-password': {
        post: {
          tags: ['Auth'], summary: 'Request password reset PIN', security: [],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { identifier: { type: 'string' } } } } } },
          responses: { 200: { description: 'Reset PIN sent via email' } },
        },
      },
      '/auth/reset-password': {
        post: {
          tags: ['Auth'], summary: 'Reset password using PIN', security: [],
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { identifier: { type: 'string' }, pin: { type: 'string' }, newPassword: { type: 'string' } } } } } },
          responses: { 200: { description: 'Password reset' }, 400: { description: 'Invalid PIN' } },
        },
      },
      '/auth/change-password': {
        put: {
          tags: ['Auth'], summary: 'Change own password (authenticated)',
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string' } } } } } },
          responses: { 200: { description: 'Password changed' }, 400: { description: 'Wrong current password' } },
        },
      },
      // ── COURSES ──────────────────────────────────────────────
      '/courses': {
        get: { tags: ['Courses'], summary: 'List all courses', responses: { 200: { description: 'Array of courses' } } },
        post: { tags: ['Courses'], summary: 'Create a course (teacher/admin)', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Course' } } } }, responses: { 201: { description: 'Course created' } } },
      },
      '/courses/enrolled': {
        get: { tags: ['Courses'], summary: 'Get enrolled courses (student)', responses: { 200: { description: 'Enrolled courses' } } },
      },
      '/courses/mine': {
        get: { tags: ['Courses'], summary: 'Get courses taught by me (teacher)', responses: { 200: { description: 'My courses' } } },
      },
      '/courses/{id}': {
        get: { tags: ['Courses'], summary: 'Get course by ID', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Course detail' }, 404: { description: 'Not found' } } },
        put: { tags: ['Courses'], summary: 'Update a course (teacher/admin)', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Updated' } } },
        delete: { tags: ['Courses'], summary: 'Delete a course (teacher/admin)', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Deleted' } } },
      },
      '/courses/{courseId}/enroll': {
        post: { tags: ['Courses'], summary: 'Enroll in a course (student)', parameters: [{ in: 'path', name: 'courseId', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Enrolled' } } },
      },
      '/courses/{courseId}/progress': {
        get: { tags: ['Courses'], summary: 'Get my progress in a course (student)', parameters: [{ in: 'path', name: 'courseId', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Progress data' } } },
      },
      // ── TESTS ────────────────────────────────────────────────
      '/tests': {
        get: { tags: ['Tests'], summary: 'List tests (role-filtered)', responses: { 200: { description: 'Tests array' } } },
        post: { tags: ['Tests'], summary: 'Create test (teacher/admin)', responses: { 201: { description: 'Test created' } } },
      },
      '/tests/{id}': {
        get: { tags: ['Tests'], summary: 'Get test by ID', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Test detail' } } },
        put: { tags: ['Tests'], summary: 'Update test', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Updated' } } },
        delete: { tags: ['Tests'], summary: 'Delete test', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Deleted' } } },
      },
      // ── ATTEMPTS ─────────────────────────────────────────────
      '/attempts/tests/{testId}/start': {
        post: {
          tags: ['Attempts'],
          summary: 'Start a new test attempt (student)',
          parameters: [{ in: 'path', name: 'testId', required: true, schema: { type: 'string' } }],
          responses: {
            201: { description: 'Attempt created — returns attemptId', content: { 'application/json': { schema: { type: 'object', properties: { attemptId: { type: 'string' } } } } } },
            400: { description: 'Already attempted / test not active' },
            403: { description: 'No access to this test' },
          },
        },
      },
      '/attempts/{attemptId}': {
        get: { tags: ['Attempts'], summary: 'Get current attempt (resume)', parameters: [{ in: 'path', name: 'attemptId', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Attempt with questions' } } },
      },
      '/attempts/{attemptId}/answer': {
        post: { tags: ['Attempts'], summary: 'Submit an answer', parameters: [{ in: 'path', name: 'attemptId', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Saved' } } },
      },
      '/attempts/{attemptId}/submit': {
        post: { tags: ['Attempts'], summary: 'Submit completed attempt', parameters: [{ in: 'path', name: 'attemptId', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Submitted and scored' } } },
      },
      '/attempts/my-attempts': {
        get: { tags: ['Attempts'], summary: 'Get all my attempts (student)', responses: { 200: { description: 'Attempts list' } } },
      },
      // ── PROGRESS ─────────────────────────────────────────────
      '/progress/time-spent': {
        post: {
          tags: ['Progress'],
          summary: 'Record time spent on a course material (student, fire-and-forget)',
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['courseId','seconds'], properties: { courseId: { type: 'string' }, materialId: { type: 'string' }, seconds: { type: 'integer' } } } } } },
          responses: { 200: { description: 'Recorded' } },
        },
      },
      // ── ADMIN ────────────────────────────────────────────────
      '/admin/users': {
        get: { tags: ['Admin'], summary: 'List all users (paginated)', responses: { 200: { description: 'Users list' } } },
      },
      '/admin/pending': {
        get: { tags: ['Admin'], summary: 'List pending approval users', responses: { 200: { description: 'Pending users' } } },
      },
      '/admin/users/{id}/approve': {
        put: { tags: ['Admin'], summary: 'Approve a user', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Approved' } } },
      },
      '/admin/users/{id}/reject': {
        delete: { tags: ['Admin'], summary: 'Reject and delete a user', parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Rejected' } } },
      },
      '/admin/audit-logs': {
        get: { tags: ['Admin'], summary: 'Retrieve audit logs', responses: { 200: { description: 'Audit log entries' } } },
      },
      // ── LEADERBOARD ─────────────────────────────────────────
      '/leaderboard': {
        get: { tags: ['Leaderboard'], summary: 'Get top-ranked students', responses: { 200: { description: 'Ranked list' } } },
      },
      // ── BADGES ───────────────────────────────────────────────
      '/badges': {
        get: { tags: ['Badges'], summary: 'Get my badges', responses: { 200: { description: 'Badge list' } } },
      },
    },
  },
  apis: [], // We use inline paths above instead of JSDoc scanning
};

module.exports = swaggerJsdoc(options);
