/**
 * logger.js
 * ------------------------------------------------------------
 * Lightweight logger wrapper around morgan.
 * ------------------------------------------------------------
 */

'use strict';

const morgan = require('morgan');

function createLogger() {
  const format = process.env.LOG_LEVEL || 'combined';
  return morgan(format);
}

module.exports = { createLogger };