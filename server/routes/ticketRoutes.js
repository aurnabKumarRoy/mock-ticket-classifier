/**
 * ticketRoutes.js
 * ------------------------------------------------------------
 * Wire controller methods to URL paths.
 * ------------------------------------------------------------
 */

'use strict';

const express = require('express');
const router = express.Router();

const controller = require('../controllers/ticketController');
const validateTicket = require('../middleware/validateTicket');

// Health check
router.get('/health', controller.health);

// Public classification endpoint
router.post('/sort-ticket', validateTicket, controller.sortTicket);

// Dashboard helpers (history + analytics)
router.get('/tickets', controller.listTickets);
router.get('/analytics', controller.analytics);

module.exports = router;