/**
 * errorHandler.js
 * ------------------------------------------------------------
 * Catch-all Express error handler.
 * ------------------------------------------------------------
 */

'use strict';

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Log to server console
  // eslint-disable-next-line no-console
  console.error('[ERROR]', err && err.stack ? err.stack : err);

  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: err.name || 'InternalServerError',
    message: err.message || 'An unexpected error occurred',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
}

module.exports = errorHandler;