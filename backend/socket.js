let _io = null;

/**
 * Initialize socket.io with an http.Server instance and JWT secret.
 * Connected clients authenticate by sending their JWT token as a query param or auth handshake.
 */
function init(httpServer) {
  const { Server } = require('socket.io');
  const jwt = require('jsonwebtoken');

  _io = new Server(httpServer, {
    cors: {
      origin: (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(o => o.trim()),
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authenticate every socket connection via JWT
  _io.use((socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = String(decoded.id || decoded._id || decoded.userId);
      socket.userRole = decoded.role;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  _io.on('connection', (socket) => {
    // Each user joins their own private room by userId
    socket.join(socket.userId);
    console.log(`[Socket] ${socket.userRole} ${socket.userId} connected`);

    socket.on('disconnect', () => {
      console.log(`[Socket] ${socket.userId} disconnected`);
    });
  });

  return _io;
}

/**
 * Get the io instance (after init has been called).
 */
function getIO() {
  return _io;
}

/**
 * Emit a notification to a specific user room.
 * @param {string} userId
 * @param {object} payload
 */
function emitToUser(userId, event, payload) {
  if (_io) {
    _io.to(String(userId)).emit(event, payload);
  }
}

module.exports = { init, getIO, emitToUser };
