/* =================================================================
   QueueStorm Ticket Classifier — frontend logic
   Used by index.html, dashboard.html, analytics.html
   Requires /shared/constants.js to be loaded first (provides QS_CONSTANTS).
   ================================================================= */

(function () {
  'use strict';

  // -------------------- API base --------------------
  const API_BASE = '';

  // -------------------- Constants (from /shared/constants.js) --------------------
  const C = window.QS_CONSTANTS || {};
  const SEVERITIES = C.SEVERITIES || ['critical', 'high', 'medium', 'low'];
  const humanise = C.humanise || ((s) => String(s || '').replace(/_/g, ' '));

  // -------------------- Toast --------------------
  function ensureToastContainer() {
    let c = document.querySelector('.toast-container');
    if (!c) {
      c = document.createElement('div');
      c.className = 'toast-container';
      document.body.appendChild(c);
    }
    return c;
  }

  function toast(message, type = 'info', timeout = 3000) {
    const c = ensureToastContainer();
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span>${escapeHtml(message)}</span>`;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(120%)';
      el.style.transition = 'all 0.3s ease';
      setTimeout(() => el.remove(), 300);
    }, timeout);
  }

  // -------------------- HTML escape / JSON highlight --------------------
  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function highlightJson(value) {
    return escapeHtml(JSON.stringify(value, null, 2))
      .replace(/&quot;([^&]+?)&quot;:/g, '<span class="json-key">&quot;$1&quot;</span>:')
      .replace(/:\s*&quot;([^&]*?)&quot;/g, ': <span class="json-str">&quot;$1&quot;</span>')
      .replace(/:\s*(-?\d+(\.\d+)?)/g, ': <span class="json-num">$1</span>')
      .replace(/:\s*(true|false)/g, ': <span class="json-bool">$1</span>')
      .replace(/:\s*null/g, ': <span class="json-null">null</span>');
  }

  // -------------------- Formatters (single source of truth) --------------------
  const severityClass = (sev) => (SEVERITIES.includes(sev) ? sev : 'other');
  const severityLabel = humanise;
  const caseTypeLabel = humanise;
  const departmentLabel = humanise;

  // -------------------- Shared UI helpers --------------------
  function renderEmpty(container, icon, msg) {
    container.innerHTML = `
      <div class="result-empty">
        <div class="icon">${escapeHtml(icon)}</div>
        <p>${escapeHtml(msg)}</p>
      </div>`;
  }

  async function withSubmitButton(form, fn) {
    const submit = form.querySelector('button[type="submit"]');
    const original = submit ? submit.innerHTML : '';
    if (submit) { submit.disabled = true; submit.innerHTML = '<span class="spinner"></span> Working…'; }
    try { return await fn(); }
    finally { if (submit) { submit.disabled = false; submit.innerHTML = original; } }
  }

  // -------------------- Theme handling --------------------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('qs-theme', theme); } catch (e) { /* ignore */ }
    const btn = document.querySelector('.theme-toggle');
    if (btn) btn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
  }
  function initTheme() {
    let saved = 'light';
    try { saved = localStorage.getItem('qs-theme') || 'light'; } catch (e) { /* ignore */ }
    applyTheme(saved);
    const btn = document.querySelector('.theme-toggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
      });
    }
  }

  // -------------------- API wrappers --------------------
  async function apiSortTicket(payload) {
    const res = await fetch(`${API_BASE}/sort-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && data.details && data.details.join(', ')) || data.message || 'Request failed';
      throw new Error(msg);
    }
    return data;
  }

  async function apiListTickets(limit = 50) {
    const res = await fetch(`${API_BASE}/tickets?limit=${limit}`);
    if (!res.ok) throw new Error('Failed to load tickets');
    return res.json();
  }

  async function apiAnalytics() {
    const res = await fetch(`${API_BASE}/analytics`);
    if (!res.ok) throw new Error('Failed to load analytics');
    return res.json();
  }

  // -------------------- Render: result card --------------------
  function renderResult(container, data) {
    if (!data) {
      renderEmpty(container, '📨', 'Submit a ticket above to see the classification result.');
      return;
    }

    const sev = severityClass(data.severity);
    const confPct = Math.round((data.confidence || 0) * 100);

    container.innerHTML = `
      <div class="result-card">
        <div class="result-header">
          <div>
            <div class="result-id">Ticket · ${escapeHtml(data.ticket_id)}</div>
            <h2 style="margin-top:0.3rem">${escapeHtml(caseTypeLabel(data.case_type))}</h2>
          </div>
          <div class="result-badges">
            <span class="badge severity-${sev}">
              <span class="dot"></span>${escapeHtml(severityLabel(data.severity))}
            </span>
            <span class="badge review-${data.human_review_required ? 'yes' : 'no'}">
              ${data.human_review_required ? '⚠ Human review required' : '✓ Auto-resolvable'}
            </span>
          </div>
        </div>

        <div class="kv-grid">
          <div class="kv">
            <span class="k">Case type</span>
            <span class="v">${escapeHtml(caseTypeLabel(data.case_type))}</span>
          </div>
          <div class="kv">
            <span class="k">Department</span>
            <span class="v">${escapeHtml(departmentLabel(data.department))}</span>
          </div>
          <div class="kv">
            <span class="k">Confidence</span>
            <span class="v">${confPct}%</span>
            <div class="confidence-bar"><div style="width:${confPct}%"></div></div>
          </div>
          <div class="kv">
            <span class="k">Severity</span>
            <span class="v">${escapeHtml(severityLabel(data.severity))}</span>
          </div>
        </div>

        <h3>Agent summary</h3>
        <div class="summary-box">${escapeHtml(data.agent_summary)}</div>

        <details>
          <summary style="cursor:pointer;font-weight:600;color:var(--text-soft)">View raw JSON response</summary>
          <pre class="json-viewer" style="margin-top:0.8rem">${highlightJson(data)}</pre>
        </details>
      </div>
    `;
  }

  // -------------------- Render: history table --------------------
  function renderHistory(container, tickets) {
    if (!tickets || tickets.length === 0) {
      renderEmpty(container, '🗂️', 'No tickets classified yet.');
      return;
    }
    const rows = tickets.map((t) => {
      const sev = severityClass(t.severity);
      const d = new Date(t.createdAt || t.updatedAt || Date.now());
      const dateStr = isNaN(d.getTime()) ? '' : d.toLocaleString();
      return `
        <tr>
          <td><span class="mono">${escapeHtml(t.ticket_id)}</span></td>
          <td>${escapeHtml(caseTypeLabel(t.case_type))}</td>
          <td><span class="badge severity-${sev}"><span class="dot"></span>${escapeHtml(severityLabel(t.severity))}</span></td>
          <td>${escapeHtml(departmentLabel(t.department))}</td>
          <td>${t.human_review_required ? '<span class="badge review-yes">⚠ Yes</span>' : '<span class="badge review-no">No</span>'}</td>
          <td>${Math.round((t.confidence || 0) * 100)}%</td>
          <td><span class="mono">${escapeHtml(dateStr)}</span></td>
        </tr>`;
    }).join('');
    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Case type</th><th>Severity</th><th>Department</th>
              <th>Review</th><th>Confidence</th><th>When</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  // -------------------- Render: analytics --------------------
  function barRows(obj, labelFn) {
    const entries = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...entries.map(([, v]) => v));
    return entries.map(([k, v]) => {
      const pct = (v / max) * 100;
      const cls = SEVERITIES.includes(k) ? k : (labelFn === severityLabel ? '' : '');
      return `
        <div class="bar-row">
          <div class="bar-label">${escapeHtml(labelFn(k))}</div>
          <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
          <div class="bar-count">${v}</div>
        </div>`;
    }).join('');
  }

  function renderAnalytics(container, data) {
    if (!data) return;
    container.innerHTML = `
      <div class="grid grid-4">
        <div class="stat-card primary">
          <div class="label">Total tickets</div>
          <div class="value">${data.total_tickets}</div>
          <div class="delta">all-time classifications</div>
        </div>
        <div class="stat-card danger">
          <div class="label">Fraud / phishing cases</div>
          <div class="value">${data.fraud_cases}</div>
          <div class="delta">requires fraud_risk</div>
        </div>
        <div class="stat-card warning">
          <div class="label">Human review required</div>
          <div class="value">${data.human_review_required}</div>
          <div class="delta">critical or phishing</div>
        </div>
        <div class="stat-card success">
          <div class="label">Auto-resolvable</div>
          <div class="value">${Math.max(0, data.total_tickets - data.human_review_required)}</div>
          <div class="delta">can be handled automatically</div>
        </div>
      </div>

      <div class="grid grid-3" style="margin-top:1.25rem">
        <div class="card">
          <h3>Case type distribution</h3>
          ${barRows(data.distribution?.case_type, caseTypeLabel) || '<p class="muted">No data yet.</p>'}
        </div>
        <div class="card">
          <h3>Severity distribution</h3>
          ${barRows(data.distribution?.severity, severityLabel) || '<p class="muted">No data yet.</p>'}
        </div>
        <div class="card">
          <h3>Department distribution</h3>
          ${barRows(data.distribution?.department, departmentLabel) || '<p class="muted">No data yet.</p>'}
        </div>
      </div>
    `;
  }

  // -------------------- Page: Dashboard --------------------
  function initDashboard() {
    const form = document.getElementById('ticketForm');
    if (!form) return;

    const resultEl = document.getElementById('result');
    const historyEl = document.getElementById('history');

    document.querySelectorAll('[data-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sample = JSON.parse(btn.getAttribute('data-sample'));
        document.getElementById('ticket_id').value = sample.ticket_id;
        document.getElementById('channel').value = sample.channel;
        document.getElementById('locale').value = sample.locale;
        document.getElementById('message').value = sample.message;
      });
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await withSubmitButton(form, async () => {
        const payload = {
          ticket_id: document.getElementById('ticket_id').value.trim(),
          channel: document.getElementById('channel').value.trim(),
          locale: document.getElementById('locale').value,
          message: document.getElementById('message').value.trim()
        };
        try {
          const data = await apiSortTicket(payload);
          renderResult(resultEl, data);
          toast('Ticket classified successfully', 'success');
          await loadHistory(historyEl);
        } catch (err) {
          toast(err.message || 'Failed to classify ticket', 'error', 5000);
        }
      });
    });

    loadHistory(historyEl);
  }

  async function loadHistory(container) {
    if (!container) return;
    try {
      const { tickets } = await apiListTickets(50);
      renderHistory(container, tickets);
    } catch (err) {
      renderEmpty(container, '⚠️', err.message);
    }
  }

  // -------------------- Page: Analytics --------------------
  function initAnalytics() {
    const container = document.getElementById('analyticsRoot');
    if (!container) return;

    const refresh = async () => {
      renderEmpty(container, '⏳', 'Loading analytics…');
      try {
        const data = await apiAnalytics();
        renderAnalytics(container, data);
      } catch (err) {
        renderEmpty(container, '⚠️', err.message);
      }
    };

    const btn = document.getElementById('refreshAnalytics');
    if (btn) btn.addEventListener('click', refresh);
    refresh();
  }

  // -------------------- Page: Index --------------------
  function initIndex() {
    const form = document.getElementById('quickForm');
    if (!form) return;
    const resultEl = document.getElementById('quickResult');

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await withSubmitButton(form, async () => {
        const payload = {
          ticket_id: document.getElementById('q_ticket_id').value.trim(),
          channel: document.getElementById('q_channel').value,
          locale: document.getElementById('q_locale').value,
          message: document.getElementById('q_message').value.trim()
        };
        try {
          const data = await apiSortTicket(payload);
          renderResult(resultEl, data);
        } catch (err) {
          toast(err.message || 'Failed', 'error');
        }
      });
    });
  }

  // -------------------- Boot --------------------
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initIndex();
    initDashboard();
    initAnalytics();
  });
})();