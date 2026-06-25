/**
 * ticketController.js
 * ------------------------------------------------------------
 * Route handlers for /health, /sort-ticket, /tickets, /analytics.
 * ------------------------------------------------------------
 */

'use strict';

const classifierService = require('../services/classifierService');
const store = require('../store');

// GET /health
function health(req, res) {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
}

// POST /sort-ticket
async function sortTicket(req, res, next) {
  try {
    const payload = {
      ticket_id: req.body.ticket_id,
      channel: req.body.channel,
      locale: req.body.locale,
      message: req.body.message
    };

    const result = classifierService.classifyTicket(payload);

    // Persist (best-effort). We save the full result incl. matched_keywords
    // and timestamps — but DO NOT return those fields in the public response.
    try {
      store.saveTicket({
        ticket_id: result.ticket_id,
        channel: payload.channel,
        locale: payload.locale,
        message: payload.message,
        case_type: result.case_type,
        severity: result.severity,
        department: result.department,
        agent_summary: result.agent_summary,
        human_review_required: result.human_review_required,
        confidence: result.confidence,
        matched_keywords: result.matched_keywords
      });
    } catch (e) {
      // Persist errors should not break the API
      console.warn('[controller] Could not persist ticket:', e.message);
    }

    // Public response shape (per spec). Internal fields stripped.
    const publicResponse = {
      ticket_id: result.ticket_id,
      case_type: result.case_type,
      severity: result.severity,
      department: result.department,
      agent_summary: result.agent_summary,
      human_review_required: result.human_review_required,
      confidence: result.confidence
    };

    // Optional: pass through locale warning from the validator
    if (req.localeWarning) {
      publicResponse._meta = { warning: req.localeWarning };
    }

    res.status(200).json(publicResponse);
  } catch (err) {
    next(err);
  }
}

// GET /tickets  (history for the dashboard)
async function listTickets(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const tickets = await store.listTickets({ limit });
    res.status(200).json({ count: tickets.length, tickets });
  } catch (err) {
    next(err);
  }
}

// GET /analytics
async function analytics(req, res, next) {
  try {
    const summary = await store.aggregateAnalytics();
    const recent = await store.listTickets({ limit: 5 });

    res.status(200).json({
      total_tickets: summary.total_tickets,
      fraud_cases: summary.fraud_cases,
      human_review_required: summary.human_review_required,
      distribution: summary.distribution,
      recent
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  health,
  sortTicket,
  listTickets,
  analytics
};