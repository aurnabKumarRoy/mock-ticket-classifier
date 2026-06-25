'use strict';

const db = require('./db');

const MAX_TICKETS = 500;

async function saveTicket(ticket) {
  const stored = { ...ticket, createdAt: new Date().toISOString() };
  await db.update({ ticket_id: ticket.ticket_id }, { $set: stored }, { upsert: true });
  const count = await db.count({});
  if (count > MAX_TICKETS) {
    const toRemove = await db.find({}).sort({ createdAt: 1 }).limit(count - MAX_TICKETS);
    for (const doc of toRemove) {
      await db.remove({ _id: doc._id });
    }
  }
  return stored;
}

async function listTickets({ limit = 100 } = {}) {
  return db.find({}).sort({ createdAt: -1 }).limit(limit);
}

async function getTicket(ticketId) {
  return db.findOne({ ticket_id: ticketId });
}

async function aggregateAnalytics() {
  const tickets = await db.find({});
  const byCaseType = {};
  const bySeverity = {};
  const byDepartment = {};
  let fraudCount = 0;
  let humanReviewCount = 0;

  for (const t of tickets) {
    byCaseType[t.case_type] = (byCaseType[t.case_type] || 0) + 1;
    bySeverity[t.severity] = (bySeverity[t.severity] || 0) + 1;
    byDepartment[t.department] = (byDepartment[t.department] || 0) + 1;
    if (t.case_type === 'phishing_or_social_engineering') fraudCount += 1;
    if (t.human_review_required) humanReviewCount += 1;
  }

  return {
    total_tickets: tickets.length,
    fraud_cases: fraudCount,
    human_review_required: humanReviewCount,
    distribution: { case_type: byCaseType, severity: bySeverity, department: byDepartment }
  };
}

async function clear() {
  await db.remove({}, { multi: true });
}

async function _size() {
  return db.count({});
}

module.exports = {
  saveTicket,
  listTickets,
  getTicket,
  aggregateAnalytics,
  clear,
  _size
};
