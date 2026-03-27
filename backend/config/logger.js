/**
 * Centralised application logger.
 *
 * Usage:
 *   const logger = require('./config/logger');
 *   logger.info('Server started', { port: 5000 });
 *   logger.error('Something broke', { error: err.message });
 *
 * Levels (ascending severity): debug < info < warn < error
 *
 * In production:  writes JSON to stdout + logs/error.log
 * In development: coloured console output
 * In test:        silent (no noise in test output)
 */

const { createLogger, format, transports } = require('winston');
const path = require('path');

const { combine, timestamp, errors, json, colorize, printf } = format;

const ENV = process.env.NODE_ENV || 'development';

// ── Development format — human-readable single line ──────────────────────────
const devFormat = combine(
  colorize(),
  timestamp({ format: 'HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp: ts, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
    return `${ts} [${level}] ${stack || message}${metaStr}`;
  })
);

// ── Production format — structured JSON for log aggregators ─────────────────
const prodFormat = combine(
  timestamp(),
  errors({ stack: true }),
  json()
);

const logger = createLogger({
  level: ENV === 'production' ? 'info' : ENV === 'test' ? 'silent' : 'debug',
  silent: ENV === 'test',
  format: ENV === 'production' ? prodFormat : devFormat,
  transports: [
    new transports.Console(),
    // Persist errors to disk in production
    ...(ENV === 'production'
      ? [
          new transports.File({
            filename: path.join(__dirname, '../logs/error.log'),
            level: 'error',
            maxsize: 5 * 1024 * 1024, // 5 MB
            maxFiles: 5,
          }),
        ]
      : []),
  ],
});

module.exports = logger;
