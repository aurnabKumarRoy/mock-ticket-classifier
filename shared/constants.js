/**
 * shared/constants.js
 * ------------------------------------------------------------
 * Shared between server and client. Loaded both via Node `require`
 * and via `<script src="/shared/constants.js"></script>` in the
 * browser (the file is also exposed by the server as a static asset).
 * ------------------------------------------------------------
 */

(function (root, factory) {
  const exported = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = exported;
  }
  root.QS_CONSTANTS = exported;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CASE_TYPES = [
    'wrong_transfer',
    'payment_failed',
    'refund_request',
    'phishing_or_social_engineering',
    'app_issue',
    'general_inquiry',
    'other'
  ];

  const SEVERITIES = ['critical', 'high', 'medium', 'low'];

  const DEPARTMENTS = [
    'dispute_resolution',
    'payments_ops',
    'customer_support',
    'fraud_risk'
  ];

  const CHANNELS = ['app', 'web', 'phone', 'email'];

  const LOCALES = ['en'];

  function humanise(s) {
    return String(s || '')
      .replace(/_/g, ' ')
      .replace(/^./, (c) => c.toUpperCase());
  }

  return {
    CASE_TYPES,
    SEVERITIES,
    DEPARTMENTS,
    CHANNELS,
    LOCALES,
    humanise
  };
});