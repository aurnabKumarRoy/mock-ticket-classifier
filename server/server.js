'use strict';

require('dotenv').config();

const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const ticketRoutes = require('./routes/ticketRoutes');
const errorHandler = require('./middleware/errorHandler');
const { createLogger } = require('./utils/logger');

const app = express();
const PORT = parseInt(process.env.PORT, 10) || 3000;
const API_PREFIXES = ['sort-ticket', 'health', 'tickets', 'analytics'];

// -------------------- Security & parsing --------------------
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:']
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

app.use(
  cors({
    origin: process.env.CORS_ORIGIN === '*' || !process.env.CORS_ORIGIN
      ? true
      : process.env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true
  })
);

app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: true, limit: '64kb' }));
app.use(createLogger());

// -------------------- Rate limiting --------------------
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
  standardHeaders: true,
  legacyHeaders: false
});
app.use(limiter);

// -------------------- Static frontend --------------------
const projectRoot = path.resolve(__dirname, '..');
const staticDir = path.resolve(projectRoot, process.env.STATIC_DIR || 'client');
app.use(express.static(staticDir));
app.use('/shared', express.static(path.resolve(projectRoot, 'shared')));

// -------------------- SPA / HTML fallback --------------------
const apiPathRegex = new RegExp(`^/(${API_PREFIXES.join('|')})(/|$)`);
const hasExtension = (p) => /\.[a-z0-9]{1,5}$/i.test(p);
const acceptsHtml = (req) => /text\/html/.test(req.headers.accept || '');

app.get(/.*/, (req, res, next) => {
  if (req.method !== 'GET') return next();
  if (hasExtension(req.path)) return next();

  if (apiPathRegex.test(req.path)) {
    if (!acceptsHtml(req)) return next();
    const rel = req.path.replace(/^\//, '');
    const filePath = rel ? path.join(staticDir, `${rel}.html`) : path.join(staticDir, 'index.html');
    return res.sendFile(filePath, (err) => {
      if (err) return next();
    });
  }

  const rel = req.path.replace(/^\//, '');
  const filePath = rel ? path.join(staticDir, `${rel}.html`) : path.join(staticDir, 'index.html');
  res.sendFile(filePath, (err) => {
    if (err) {
      res.sendFile(path.join(staticDir, 'index.html'), (e2) => {
        if (e2) res.status(404).send('Not found');
      });
    }
  });
});

// -------------------- API routes --------------------
app.use('/', ticketRoutes);

// -------------------- 404 for unknown routes --------------------
app.use((req, res) => {
  res.status(404).json({ error: 'NotFound', message: `No route for ${req.method} ${req.path}` });
});

// -------------------- Error handler --------------------
app.use(errorHandler);

// -------------------- Boot --------------------
if (require.main === module) {
  const server = http.createServer(app);

  server.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`\n  \u26A1 QueueStorm Ticket Classifier (nedb)`);
    // eslint-disable-next-line no-console
    console.log(`  \u2713 Listening on http://localhost:${PORT}`);
    // eslint-disable-next-line no-console
    console.log(`  \u2713 Health:    http://localhost:${PORT}/health`);
    // eslint-disable-next-line no-console
    console.log(`  \u2713 Dashboard: http://localhost:${PORT}/dashboard`);
    // eslint-disable-next-line no-console
    console.log(`  \u2713 Analytics: http://localhost:${PORT}/analytics\n`);
    // eslint-disable-next-line no-console
    console.log(`  \u2139  Using nedb persistent store (data/ directory)\n`);
  });

  const shutdown = (signal) => {
    // eslint-disable-next-line no-console
    console.log(`\n[server] ${signal} received \u2014 shutting down gracefully...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = app;
