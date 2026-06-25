/**
 * run-tests.js
 * ------------------------------------------------------------
 * Lightweight test runner (no external deps).
 * Tests the classifier service against a battery of cases.
 * Run with:  npm test
 * ------------------------------------------------------------
 */

'use strict';

const path = require('path');
const { classifyTicket } = require(path.resolve(__dirname, '..', 'server', 'services', 'classifierService'));

const cases = [
  // Spec example
  {
    name: 'Spec example: wrong_transfer (English)',
    input: {
      ticket_id: 'T-001',
      channel: 'app',
      locale: 'en',
      message: 'I sent 5000 taka to a wrong number this morning, please help me get it back'
    },
    expect: {
      case_type: 'wrong_transfer',
      severity: 'high',
      department: 'dispute_resolution',
      human_review_required: false,
      confidence_min: 0.85
    }
  },

  {
    name: 'English payment_failed',
    input: {
      ticket_id: 'T-002',
      channel: 'app',
      locale: 'en',
      message: 'Payment failed but my balance is deducted. Please help!'
    },
    expect: { case_type: 'payment_failed', severity: 'high', department: 'payments_ops' }
  },
  {
    name: 'Refund request (small) → low',
    input: {
      ticket_id: 'T-003',
      channel: 'web',
      locale: 'en',
      message: 'I want a refund of 500 taka please.'
    },
    expect: { case_type: 'refund_request', severity: 'low', department: 'customer_support' }
  },
  {
    name: 'Refund request (large) → medium',
    input: {
      ticket_id: 'T-004',
      channel: 'web',
      locale: 'en',
      message: 'I want my money back, I cancelled a 25000 taka transaction'
    },
    expect: { case_type: 'refund_request', severity: 'medium' }
  },
  {
    name: 'Phishing — OTP ask',
    input: {
      ticket_id: 'T-005',
      channel: 'phone',
      locale: 'en',
      message: 'Someone called asking for my OTP and PIN number'
    },
    expect: {
      case_type: 'phishing_or_social_engineering',
      severity: 'critical',
      human_review_required: true,
      department: 'fraud_risk'
    }
  },
  {
    name: 'Other → customer_support',
    input: {
      ticket_id: 'T-006',
      channel: 'app',
      locale: 'en',
      message: 'Hello, what time do you open?'
    },
    expect: { department: 'customer_support' }
  }
];

let passed = 0;
let failed = 0;
const failures = [];

for (const tc of cases) {
  let result;
  try {
    result = classifyTicket(tc.input);
  } catch (err) {
    failed += 1;
    failures.push({ name: tc.name, error: err.message });
    continue;
  }

  const errors = [];
  const exp = tc.expect || {};
  if (exp.case_type && result.case_type !== exp.case_type) {
    errors.push(`case_type expected ${exp.case_type} got ${result.case_type}`);
  }
  if (exp.severity && result.severity !== exp.severity) {
    errors.push(`severity expected ${exp.severity} got ${result.severity}`);
  }
  if (exp.department && result.department !== exp.department) {
    errors.push(`department expected ${exp.department} got ${result.department}`);
  }
  if (typeof exp.human_review_required === 'boolean' && result.human_review_required !== exp.human_review_required) {
    errors.push(`human_review_required expected ${exp.human_review_required} got ${result.human_review_required}`);
  }
  if (typeof exp.confidence_min === 'number' && result.confidence < exp.confidence_min) {
    errors.push(`confidence expected >= ${exp.confidence_min} got ${result.confidence}`);
  }
  if (!result.agent_summary || typeof result.agent_summary !== 'string') {
    errors.push('agent_summary missing');
  }
  // Safety check — must NEVER ask for sensitive info in summary
  const summary = (result.agent_summary || '').toLowerCase();
  if (/(please\s+(provide|send|share).*(otp|pin|password|cvv|card\s*number))|(what\s+is\s+your\s+(otp|pin|password))/.test(summary)) {
    errors.push('agent_summary leaks a request for sensitive info');
  }

  if (errors.length === 0) {
    passed += 1;
    // eslint-disable-next-line no-console
    console.log(`  ✓ ${tc.name}`);
  } else {
    failed += 1;
    failures.push({ name: tc.name, errors });
    // eslint-disable-next-line no-console
    console.log(`  ✗ ${tc.name}\n    ${errors.join('\n    ')}`);
  }
}

// eslint-disable-next-line no-console
console.log(`\n  ${passed} passed · ${failed} failed`);
if (failed > 0) {
  // eslint-disable-next-line no-console
  console.log('\n  Failures:');
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(failures, null, 2));
  process.exit(1);
} else {
  process.exit(0);
}