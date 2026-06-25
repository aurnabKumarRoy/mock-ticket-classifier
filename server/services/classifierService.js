/**
 * classifierService.js
 * ------------------------------------------------------------
 * Core rule-based classification engine for English-language support tickets.
 * ------------------------------------------------------------
 * Returns:
 *   {
 *     case_type, severity, department, agent_summary,
 *     human_review_required, confidence
 *   }
 * ------------------------------------------------------------
 * Safety rules (NEVER asks user for OTP / PIN / password / card).
 * ------------------------------------------------------------
 */

'use strict';

// ------------------------------------------------------------
// Keyword dictionaries (English)
// Each keyword has a weight — more specific phrases score higher.
// Keywords are pre-normalised once at module load for hot-path speed.
// ------------------------------------------------------------
const KEYWORDS = {
  wrong_transfer: {
    weight: 1.6,
    list: [
      'wrong number', 'wrong account', 'wrong recipient',
      'accidental transfer', 'sent to wrong', 'mistaken transfer',
      'transferred to wrong', 'wrongly sent', 'sent accidentally',
      'sent to a wrong number', 'sent money to wrong',
      'sent to wrong number', 'get it back', 'recover my money'
    ]
  },
  payment_failed: {
    weight: 1.0,
    list: [
      'payment failed', 'transaction failed', 'balance deducted',
      'money deducted but not received', 'deducted but not credited',
      'payment not received', 'failed transaction', 'pending transaction',
      'money deducted', 'amount deducted', 'transaction declined'
    ]
  },
  refund_request: {
    weight: 0.9,
    list: [
      'refund', 'return money', 'cancel transaction', 'money back',
      'want refund', 'please refund', 'refund please', 'reimburse'
    ]
  },
  phishing_or_social_engineering: {
    weight: 1.1,
    list: [
      'otp', 'one time password', 'pin', 'password', 'cvv',
      'scam', 'fraud', 'fraudulent', 'phishing', 'social engineering',
      'suspicious call', 'suspicious sms', 'fake call', 'fake message',
      'asked for otp', 'asked for pin', 'asked for password',
      'someone asked', 'impersonator', 'impersonation'
    ]
  },
  app_issue: {
    weight: 0.6,
    list: [
      'app crash', 'app not working', 'app down', 'cannot login',
      'login problem', 'cannot open', 'app issue', 'app error',
      'app bug', 'application error'
    ]
  },
  general_inquiry: {
    weight: 0.5,
    list: [
      'how to', 'help me', 'information', 'inquiry', 'question'
    ]
  }
};

// ------------------------------------------------------------
// Pre-compute normalised keywords ONCE at module load.
// Avoids per-request .toLowerCase() and .split() work.
// Each entry: { kw (lowercased), specificity (1.0–1.2), weight }
// ------------------------------------------------------------
const KEYWORDS_NORMALISED = {};
for (const [caseType, dict] of Object.entries(KEYWORDS)) {
  KEYWORDS_NORMALISED[caseType] = dict.list.map((kw) => {
    const normalised = normaliseStatic(kw);
    return {
      kw: normalised,
      // Longer phrases are more specific → higher signal
      specificity: Math.min(normalised.split(/\s+/).length / 3, 1.2),
      weight: dict.weight
    };
  });
}

// Module-level normaliser.
function normaliseStatic(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[?!.,;:()"`']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ------------------------------------------------------------
// Agent summary templates (one neutral sentence per case type).
// The agent NEVER asks for OTP / PIN / password / full card #.
// ------------------------------------------------------------
const SUMMARY_TEMPLATES = {
  wrong_transfer:
    'Customer reports sending money to an incorrect recipient and requests assistance in recovering the funds.',
  payment_failed:
    'Customer reports that a payment was unsuccessful despite an amount being debited from their account.',
  refund_request:
    'Customer is requesting a refund or cancellation of a recent transaction.',
  phishing_or_social_engineering:
    'Customer reports a suspected phishing or social-engineering attempt requesting sensitive account information.',
  app_issue:
    'Customer is reporting a technical issue with the application.',
  general_inquiry:
    'Customer has a general inquiry that requires clarification.',
  other:
    'Customer has submitted a support request that requires manual review.'
};

// ------------------------------------------------------------
// Department mapping (per spec).
// ------------------------------------------------------------
const DEPARTMENT_MAP = {
  wrong_transfer: 'dispute_resolution',
  payment_failed: 'payments_ops',
  refund_request: 'customer_support',
  phishing_or_social_engineering: 'fraud_risk',
  app_issue: 'customer_support',
  general_inquiry: 'customer_support',
  other: 'customer_support'
};

// ------------------------------------------------------------
// Detect case type from message.
// Returns { caseType, confidence, matchedKeywords, scores }.
// `normalised` MUST be passed in already-normalised text.
// ------------------------------------------------------------
function detectCaseType(normalised) {
  const scores = {};
  for (const [caseType, entries] of Object.entries(KEYWORDS_NORMALISED)) {
    let weighted = 0;
    const matched = [];
    for (const { kw, weight, specificity } of entries) {
      if (!kw) continue;
      const occurrences = normalised.split(kw).length - 1;
      if (occurrences > 0) {
        weighted += occurrences * weight * specificity;
        matched.push(kw);
      }
    }
    scores[caseType] = { weightedScore: weighted, matchedKeywords: matched };
  }

  let bestType = 'other';
  let bestWeighted = 0;
  let bestMatched = [];
  for (const [caseType, { weightedScore, matchedKeywords }] of Object.entries(scores)) {
    if (weightedScore > bestWeighted) {
      bestWeighted = weightedScore;
      bestType = caseType;
      bestMatched = matchedKeywords;
    }
  }

  if (bestWeighted === 0) {
    return { caseType: 'other', confidence: 0.4, matchedKeywords: [], scores };
  }

  // Confidence curve:
  //   weighted >= 2.0  → strong   → 0.92 - 0.99
  //   weighted >= 1.2  → moderate → 0.75 - 0.91
  //   weighted >= 0.6  → weak     → 0.55 - 0.74
  //   else             → 0.40 - 0.54
  let baseConfidence;
  if (bestWeighted >= 2.0) baseConfidence = 0.92 + Math.min((bestWeighted - 2.0) * 0.04, 0.07);
  else if (bestWeighted >= 1.2) baseConfidence = 0.75 + Math.min((bestWeighted - 1.2) * 0.20, 0.16);
  else if (bestWeighted >= 0.6) baseConfidence = 0.55 + Math.min((bestWeighted - 0.6) * 0.30, 0.19);
  else baseConfidence = 0.40 + Math.min(bestWeighted * 0.15, 0.14);

  if (bestMatched.length >= 2) baseConfidence = Math.min(baseConfidence + 0.04, 0.99);
  if (bestMatched.length >= 3) baseConfidence = Math.min(baseConfidence + 0.03, 0.99);

  return {
    caseType: bestType,
    confidence: Number(baseConfidence.toFixed(2)),
    matchedKeywords: bestMatched,
    scores
  };
}

// ------------------------------------------------------------
// Detect severity (uses already-normalised message).
// ------------------------------------------------------------
function detectSeverity(caseType, normalised) {
  if (caseType === 'phishing_or_social_engineering') return 'critical';
  if (caseType === 'wrong_transfer' || caseType === 'payment_failed') return 'high';

  if (caseType === 'refund_request') {
    const amountMatch = normalised.match(/(\d{4,7})\s*(taka|tk|bdt)?/);
    if (amountMatch && parseInt(amountMatch[1], 10) >= 10000) return 'medium';
    return 'low';
  }

  if (caseType === 'app_issue' || caseType === 'general_inquiry') return 'low';
  return 'low';
}

const generateSummary = (caseType) => SUMMARY_TEMPLATES[caseType] || SUMMARY_TEMPLATES.other;
const needsHumanReview = (severity, caseType) =>
  severity === 'critical' || caseType === 'phishing_or_social_engineering';

// ------------------------------------------------------------
// MAIN: classify a ticket end-to-end.
// ------------------------------------------------------------
function classifyTicket({ ticket_id, channel, locale, message }) {
  if (!message || typeof message !== 'string') {
    throw new Error('message is required and must be a string');
  }

  // Normalise ONCE per request (was previously normalised twice).
  const normalised = normaliseStatic(message);

  const { caseType, confidence, matchedKeywords } = detectCaseType(normalised);
  const severity = detectSeverity(caseType, normalised);
  const department = DEPARTMENT_MAP[caseType] || 'customer_support';
  const agent_summary = generateSummary(caseType);
  const human_review_required = needsHumanReview(severity, caseType);

  return {
    ticket_id,
    case_type: caseType,
    severity,
    department,
    agent_summary,
    human_review_required,
    confidence,
    matched_keywords: matchedKeywords,
    locale: locale || 'en',
    channel: channel || 'unknown',
    classified_at: new Date().toISOString()
  };
}

module.exports = {
  classifyTicket,
  // exported for unit tests
  _internals: {
    detectCaseType,
    detectSeverity,
    generateSummary,
    needsHumanReview,
    normalise: normaliseStatic
  }
};