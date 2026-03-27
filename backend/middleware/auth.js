const jwt = require('jsonwebtoken');

// Cookie name used by login/logout endpoints
const COOKIE_NAME = 'qgx_token';

/**
 * Middleware: Verifies JWT token from httpOnly cookie (preferred) or Authorization header.
 * Attaches user info to req.user if valid.
 */
function authGuard(req, res, next) {
  // Prefer httpOnly cookie; fall back to Authorization header for legacy clients
  const token = req.cookies?.[COOKIE_NAME] || req.header('Authorization')?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ message: 'No token provided. Access denied.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
}

/**
 * Middleware: Restricts access to specific roles.
 * Usage: roleGuard('admin') or roleGuard('teacher', 'admin')
 */
function roleGuard(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }
    next();
  };
}

module.exports = { authGuard, roleGuard };
