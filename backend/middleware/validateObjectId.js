const { isValidObjectId } = require('mongoose');

/**
 * Checks named route parameters that must be valid Mongo ObjectIds.
 * Used via router.param() so params are guaranteed to be populated.
 *
 * Covers all common param names used across routes:
 *   :id, :userId, :testId, :attemptId, :courseId, :materialId, :commentId,
 *   :questionId, :entryId, :feedbackId, :messageId, :batchId, :seriesId, :assignmentId
 */
const OBJECT_ID_PARAMS = new Set([
  'id',
  'userId',
  'testId',
  'attemptId',
  'courseId',
  'materialId',
  'commentId',
  'questionId',
  'entryId',
  'feedbackId',
  'messageId',
  'batchId',
  'seriesId',
  'assignmentId',
]);

/**
 * router.param handler — called by Express when a route with an ID-named param
 * is matched.  Signature: (req, res, next, value, paramName)
 */
function validateParam(req, res, next, value, paramName) {
  if (!isValidObjectId(value)) {
    return res.status(400).json({ message: `Invalid ${paramName}: not a valid ID.` });
  }
  next();
}

/**
 * Register validateParam on a router for every known ObjectId param name.
 * Call this once on each Express Router that handles ID params.
 *
 * Usage (in a route file or server.js):
 *   const { registerParamValidation } = require('./middleware/validateObjectId');
 *   registerParamValidation(router);
 */
function registerParamValidation(router) {
  for (const paramName of OBJECT_ID_PARAMS) {
    router.param(paramName, validateParam);
  }
}

module.exports = { OBJECT_ID_PARAMS, validateParam, registerParamValidation };

