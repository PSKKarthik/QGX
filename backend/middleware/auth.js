const jwt = require('jsonwebtoken');

/**
 * Middleware: Verifies JWT token from Authorization header.
 * Attaches user info to req.user if valid.
 */
function authGuard(req, res, next) {
  const token = req.header('Authorization')?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ message: 'No token provided. Access denied.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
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
