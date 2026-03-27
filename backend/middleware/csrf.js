/**
 * CSRF defence-in-depth middleware.
 *
 * Strategy: require a custom `X-Requested-With: XMLHttpRequest` header on every
 * state-changing request (POST / PUT / PATCH / DELETE).
 *
 * Rationale:
 *  - Browsers block cross-origin requests from setting arbitrary custom headers
 *    without a successful CORS preflight.
 *  - Our CORS config only allows listed origins (credentials: true), so cross-site
 *    preflights will already fail — but this header check adds a second layer.
 *  - Combined with SameSite=Strict cookies (production) this makes CSRF
 *    practically impossible even on older browsers.
 *
 * Exempt:
 *  - GET / HEAD / OPTIONS — safe/idempotent methods.
 *  - POST /api/auth/login and /api/auth/register — called before the cookie is
 *    set, and the auth rate-limiter already throttles abuse.
 */

const EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/admin-login',
  '/api/auth/register',
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/auth/forgot-password',
  '/api/auth/verify-reset-pin',
  '/api/auth/reset-password',
  '/api/v1/auth/login',
  '/api/v1/auth/admin-login',
  '/api/v1/auth/register',
  '/api/v1/auth/send-otp',
  '/api/v1/auth/verify-otp',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/verify-reset-pin',
  '/api/v1/auth/reset-password',
]);

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function csrfGuard(req, res, next) {
  if (!UNSAFE_METHODS.has(req.method)) return next();
  if (EXEMPT_PATHS.has(req.path) || EXEMPT_PATHS.has(req.url.split('?')[0])) return next();

  const xrw = req.headers['x-requested-with'];
  if (xrw && xrw.toLowerCase() === 'xmlhttprequest') return next();

  return res.status(403).json({ message: 'Forbidden: CSRF check failed.' });
}

module.exports = csrfGuard;
