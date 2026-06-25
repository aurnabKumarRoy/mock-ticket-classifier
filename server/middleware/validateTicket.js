/**
 * validateTicket.js
 * ------------------------------------------------------------
 * Express middleware that validates the body of POST /sort-ticket.
 * ------------------------------------------------------------
 */

'use strict';

const { LOCALES } = require('../../shared/constants');

function validateTicket(req, res, next) {
  const { ticket_id, channel, locale, message } = req.body || {};

  const errors = [];

  if (!ticket_id || typeof ticket_id !== 'string' || ticket_id.trim() === '') {
    errors.push('ticket_id is required and must be a non-empty string');
  }

  if (!channel || typeof channel !== 'string' || channel.trim() === '') {
    errors.push('channel is required and must be a non-empty string');
  }

  if (!locale || typeof locale !== 'string' || !LOCALES.includes(locale.trim().toLowerCase())) {
    errors.push(`locale must be one of: ${LOCALES.join(', ')}`);
  } else {
    req.body.locale = locale.trim().toLowerCase();
  }

  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    errors.push('message is required and must be a non-empty string');
  } else if (message.length > 5000) {
    errors.push('message must be 5000 characters or fewer');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      error: 'ValidationError',
      details: errors
    });
  }

  // Trim strings. Channel is left as-is (preserve casing like "WhatsApp").
  req.body.ticket_id = ticket_id.trim();
  req.body.channel = channel.trim();
  req.body.locale = req.body.locale || 'en';
  req.body.message = message.trim();

  next();
}

module.exports = validateTicket;