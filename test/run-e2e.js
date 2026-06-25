/**
 * run-e2e.js
 * ------------------------------------------------------------
 * End-to-end HTTP test against a running server.
 * Usage:  node test/run-e2e.js   (expects server on PORT 3001)
 *         PORT=3000 node test/run-e2e.js
 * ------------------------------------------------------------
 */

'use strict';

const http = require('http');
const PORT = parseInt(process.env.PORT, 10) || 3000;
const BASE = `http://localhost:${PORT}`;

function request(path, opts = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const data = opts.body ? JSON.stringify(opts.body) : null;
    const headers = { ...(opts.headers || {}) };
    // Default to JSON accept for API calls; opt out via opts.acceptHtml.
    if (!('Accept' in headers)) {
      headers['Accept'] = opts.acceptHtml ? 'text/html' : 'application/json';
    }
    if (data) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = Buffer.byteLength(data);
    }
    const req = http.request(
      { method: opts.method || 'GET', hostname: url.hostname, port: url.port, path: url.pathname + url.search, headers },
      (res) => {
        let chunks = '';
        res.on('data', (c) => (chunks += c));
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(chunks); } catch (_) { /* not JSON */ }
          resolve({ status: res.statusCode, body: parsed, raw: chunks });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

let passed = 0;
let failed = 0;
const failures = [];

async function expect(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    failures.push({ name, error: err.message });
    console.log(`  ✗ ${name}\n    ${err.message}`);
  }
}

function assertEq(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
function assertTrue(cond, label) { if (!cond) throw new Error(label); }
function assertStatus(res, expected) { assertEq(res.status, expected, 'status'); }

(async () => {
  console.log(`\n  E2E tests against ${BASE}\n`);

  // -------------------- HEALTH --------------------
  await expect('GET /health returns 200 + status:healthy', async () => {
    const res = await request('/health');
    assertStatus(res, 200);
    assertEq(res.body.status, 'healthy', 'status field');
    assertTrue(typeof res.body.timestamp === 'string', 'timestamp is a string');
    assertTrue(!isNaN(Date.parse(res.body.timestamp)), 'timestamp parses as a date');
  });

  // -------------------- SORT-TICKET — spec example --------------------
  await expect('POST /sort-ticket — spec example returns clean public response', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: {
        ticket_id: 'E2E-001',
        channel: 'app',
        locale: 'en',
        message: 'I sent 5000 taka to a wrong number this morning, please help me get it back'
      }
    });
    assertStatus(res, 200);
    assertEq(res.body.ticket_id, 'E2E-001', 'ticket_id');
    assertEq(res.body.case_type, 'wrong_transfer', 'case_type');
    assertEq(res.body.severity, 'high', 'severity');
    assertEq(res.body.department, 'dispute_resolution', 'department');
    assertEq(typeof res.body.agent_summary, 'string', 'agent_summary is string');
    assertEq(typeof res.body.human_review_required, 'boolean', 'human_review_required is boolean');
    assertTrue(res.body.confidence >= 0.85, `confidence >= 0.85 (got ${res.body.confidence})`);
    // Leaky abstraction check — _meta must NOT leak (unless it's a warning)
    assertTrue(!res.body._meta || Object.keys(res.body._meta).length === 0 || res.body._meta.warning,
      'no _meta debug fields leaked');
    // Internal fields must not leak
    assertTrue(!('matched_keywords' in res.body), 'matched_keywords not in public response');
    assertTrue(!('classified_at' in res.body), 'classified_at not in public response');
  });

  // -------------------- Phishing (critical + human review) --------------------
  await expect('POST /sort-ticket — phishing → critical + human_review_required', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-PHISH', channel: 'phone', locale: 'en', message: 'Someone called asking for my OTP and PIN number' }
    });
    assertStatus(res, 200);
    assertEq(res.body.case_type, 'phishing_or_social_engineering', 'case_type');
    assertEq(res.body.severity, 'critical', 'severity');
    assertEq(res.body.department, 'fraud_risk', 'department');
    assertEq(res.body.human_review_required, true, 'human_review_required');
  });

  // -------------------- Refund (large → medium) --------------------
  await expect('POST /sort-ticket — large refund → medium', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-RF-L', channel: 'web', locale: 'en', message: 'I want my money back, please refund 25000 taka' }
    });
    assertStatus(res, 200);
    assertEq(res.body.case_type, 'refund_request', 'case_type');
    assertEq(res.body.severity, 'medium', 'severity');
  });

  // -------------------- Refund (small → low) --------------------
  await expect('POST /sort-ticket — small refund → low', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-RF-S', channel: 'web', locale: 'en', message: 'Please refund 500 taka' }
    });
    assertStatus(res, 200);
    assertEq(res.body.severity, 'low', 'severity');
  });

  // -------------------- Other → customer_support --------------------
  await expect('POST /sort-ticket — other → customer_support, low', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-OTHER', channel: 'app', locale: 'en', message: 'Hello, what time do you open?' }
    });
    assertStatus(res, 200);
    assertEq(res.body.department, 'customer_support', 'department');
    assertEq(res.body.severity, 'low', 'severity');
  });

  // -------------------- Channel casing preserved --------------------
  await expect('POST /sort-ticket — preserves channel casing (WhatsApp)', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-CHANNEL', channel: 'WhatsApp', locale: 'en', message: 'I want a refund please' }
    });
    assertStatus(res, 200);
    // The public response doesn't include channel — but the ticket should be stored with original casing.
    // We verify via /tickets.
    const list = await request('/tickets?limit=20');
    const found = list.body.tickets.find((t) => t.ticket_id === 'E2E-CHANNEL');
    assertTrue(found, 'ticket stored');
    assertEq(found.channel, 'WhatsApp', 'channel casing preserved');
  });



  // -------------------- Validation: missing fields --------------------
  await expect('POST /sort-ticket — missing fields → 400 ValidationError', async () => {
    const res = await request('/sort-ticket', { method: 'POST', body: { ticket_id: 'X' } });
    assertStatus(res, 400);
    assertEq(res.body.error, 'ValidationError', 'error type');
    assertTrue(Array.isArray(res.body.details), 'details is array');
    assertTrue(res.body.details.length >= 3, '3+ validation errors');
  });

  // -------------------- Validation: empty message --------------------
  await expect('POST /sort-ticket — empty message → 400', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-EMPTY', channel: 'app', locale: 'en', message: '   ' }
    });
    assertStatus(res, 400);
    assertEq(res.body.error, 'ValidationError', 'error');
  });

  // -------------------- Validation: wrong types --------------------
  await expect('POST /sort-ticket — message not a string → 400', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-TYPE', channel: 'app', locale: 'en', message: 12345 }
    });
    assertStatus(res, 400);
    assertEq(res.body.error, 'ValidationError', 'error');
  });

  // -------------------- Validation: oversized message --------------------
  await expect('POST /sort-ticket — >5000 chars → 400', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-LONG', channel: 'app', locale: 'en', message: 'a'.repeat(5001) }
    });
    assertStatus(res, 400);
  });

  // -------------------- 404 — unknown route --------------------
  await expect('GET /unknown-route (extensionless) → SPA fallback serves index.html (200)', async () => {
    const res = await request('/unknown-route-xyz');
    assertStatus(res, 200);
    assertTrue(res.raw.includes('<!DOCTYPE html>') || res.raw.includes('<html'), 'returns HTML');
  });

  await expect('GET /nonexistent.css → 404 (static asset not found)', async () => {
    const res = await request('/nonexistent.css');
    assertStatus(res, 404);
  });

  await expect('GET /nonexistent.png → 404 (image asset not found)', async () => {
    const res = await request('/nonexistent.png', { acceptHtml: false });
    assertStatus(res, 404);
  });

  await expect('Content negotiation: GET /analytics with Accept:application/json returns JSON', async () => {
    const res = await request('/analytics', { acceptHtml: false });
    assertStatus(res, 200);
    assertTrue(typeof res.body.total_tickets === 'number', 'JSON API response shape');
  });

  await expect('Content negotiation: GET /analytics with Accept:text/html returns HTML', async () => {
    const res = await request('/analytics', { acceptHtml: true });
    assertStatus(res, 200);
    assertTrue(res.raw.includes('<!DOCTYPE html>'), 'returns HTML');
  });

  // -------------------- /tickets returns history --------------------
  await expect('GET /tickets returns previously-stored tickets', async () => {
    const res = await request('/tickets?limit=10');
    assertStatus(res, 200);
    assertTrue(Array.isArray(res.body.tickets), 'tickets is array');
    assertTrue(res.body.count >= 5, 'at least 5 tickets stored');
    // Each entry has required fields
    for (const t of res.body.tickets) {
      assertTrue(t.ticket_id, 'ticket has ticket_id');
      assertTrue(t.case_type, 'ticket has case_type');
      assertTrue(t.severity, 'ticket has severity');
      assertTrue(typeof t.human_review_required === 'boolean', 'has human_review_required');
    }
  });

  // -------------------- /tickets limit param --------------------
  await expect('GET /tickets?limit=1 returns at most 1 ticket', async () => {
    const res = await request('/tickets?limit=1');
    assertStatus(res, 200);
    assertTrue(res.body.tickets.length <= 1, 'limit honoured');
  });

  // -------------------- /tickets invalid limit --------------------
  await expect('GET /tickets?limit=99999 caps at 200', async () => {
    const res = await request('/tickets?limit=99999');
    assertStatus(res, 200);
    assertTrue(res.body.tickets.length <= 200, 'limit capped at 200');
  });

  // -------------------- /analytics returns aggregations --------------------
  await expect('GET /analytics returns aggregations + recent', async () => {
    const res = await request('/analytics');
    assertStatus(res, 200);
    assertTrue(typeof res.body.total_tickets === 'number', 'total_tickets is number');
    assertTrue(typeof res.body.fraud_cases === 'number', 'fraud_cases is number');
    assertTrue(typeof res.body.human_review_required === 'number', 'human_review_required is number');
    assertTrue(res.body.distribution, 'distribution exists');
    assertTrue(res.body.distribution.case_type, 'distribution.case_type');
    assertTrue(res.body.distribution.severity, 'distribution.severity');
    assertTrue(res.body.distribution.department, 'distribution.department');
    assertTrue(Array.isArray(res.body.recent), 'recent is array');
  });

  // -------------------- Static assets serve --------------------
  await expect('GET /style.css → 200 with text/css', async () => {
    const res = await request('/style.css');
    assertStatus(res, 200);
  });

  await expect('GET /script.js → 200', async () => {
    const res = await request('/script.js');
    assertStatus(res, 200);
  });

  await expect('GET /shared/constants.js → 200', async () => {
    const res = await request('/shared/constants.js');
    assertStatus(res, 200);
    assertTrue(res.raw.includes('CASE_TYPES') || res.raw.includes('SEVERITIES'), 'exposes constants');
  });

  await expect('GET / → 200 (index.html)', async () => {
    const res = await request('/');
    assertStatus(res, 200);
    assertTrue(res.raw.includes('<!DOCTYPE html>'), 'returns HTML');
  });

  await expect('GET /dashboard (HTML) → 200', async () => {
    const res = await request('/dashboard', { acceptHtml: true });
    assertStatus(res, 200);
    assertTrue(res.raw.includes('<!DOCTYPE html>'), 'returns HTML');
  });

  await expect('GET /analytics (HTML) → 200', async () => {
    const res = await request('/analytics', { acceptHtml: true });
    assertStatus(res, 200);
    assertTrue(res.raw.includes('<!DOCTYPE html>'), 'returns HTML');
  });

  // -------------------- Safety: agent_summary never asks for OTP/PIN/etc --------------------
  await expect('Agent summary NEVER asks user for OTP/PIN/password/card', async () => {
    const res = await request('/sort-ticket', {
      method: 'POST',
      body: { ticket_id: 'E2E-SAFE', channel: 'phone', locale: 'en', message: 'Someone called me asking for my OTP' }
    });
    assertStatus(res, 200);
    const s = res.body.agent_summary.toLowerCase();
    assertTrue(!/(please\s+(provide|send|share).*otp)/.test(s), 'no OTP request');
    assertTrue(!/(please\s+(provide|send|share).*pin)/.test(s), 'no PIN request');
    assertTrue(!/(please\s+(provide|send|share).*password)/.test(s), 'no password request');
    assertTrue(!/(please\s+(provide|send|share).*card)/.test(s), 'no card request');
  });

  // -------------------- Summary --------------------
  console.log(`\n  ${passed} passed · ${failed} failed`);
  if (failed > 0) {
    console.log('\n  Failures:');
    console.log(JSON.stringify(failures, null, 2));
    process.exit(1);
  } else {
    console.log('\n  🎉 All E2E tests passed!');
    process.exit(0);
  }
})();