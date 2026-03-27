/**
 * Minimal Express app for testing — no DB connection, no socket.io, no static files.
 * Imports only the route files needed for each test suite.
 */

const express     = require('express');
const cookieParser = require('cookie-parser');
const { registerParamValidation } = require('../../middleware/validateObjectId');
const csrfGuard   = require('../../middleware/csrf');

function buildApp(routeMounts) {
  const app = express();
  const router = express.Router();

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use('/', csrfGuard);

  // Register ObjectId param validation on the router
  registerParamValidation(router);

  for (const [path, subRouter] of Object.entries(routeMounts)) {
    router.use(path, subRouter);
  }

  app.use('/', router);

  return app;
}

module.exports = { buildApp };
