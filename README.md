# QueueStorm Warmup — Mock Ticket Classifier

A production-ready full-stack web app that **classifies customer support tickets** into case type, severity, department, agent summary, human review flag, and confidence score. Built for the **QueueStorm Warmup: Mock Preliminary Task** hackathon.

> ✅ **No database.** Everything lives in process memory. Start → classify → done. Restart = fresh state.

---

## ✨ Features

- **REST API** with `GET /health` and `POST /sort-ticket` endpoints
- **Rule-based engine** with weighted confidence scoring
- **Dashboard UI** with ticket input form, JSON viewer, classification & severity badges
- **Analytics page** — totals, distributions (case type / severity / department), fraud count
- **Ticket history** kept in-memory (last 500 tickets)
- **Dark mode** toggle (persists in `localStorage`)
- **Mobile responsive** layout
- **HTTPS compatible** — put it behind a TLS-terminating proxy or use a cert
- **Production folder structure** with routes / controllers / services / middleware separation
- **Security** — helmet, CORS, rate limiting, request validation, structured logging

---

## 📁 Project Structure

```
mock/
├── client/
│   ├── index.html           # Landing / API docs page
│   ├── dashboard.html       # Submit tickets + view history
│   ├── analytics.html       # Charts + fraud counts
│   ├── style.css            # All styles (light + dark mode)
│   └── script.js            # Frontend logic
│
├── server/
│   ├── server.js            # Express bootstrap
│   ├── store.js             # In-memory ticket store
│   ├── routes/
│   │   └── ticketRoutes.js
│   ├── controllers/
│   │   └── ticketController.js
│   ├── services/
│   │   └── classifierService.js   # Core classification logic
│   ├── middleware/
│   │   ├── validateTicket.js
│   │   └── errorHandler.js
│   └── utils/
│       └── logger.js
│
├── shared/
│   └── constants.js         # Shared enums (CASE_TYPES, SEVERITIES, …)
│
├── test/
│   ├── run-tests.js         # 10 unit tests
│   └── run-e2e.js           # 30 HTTP integration tests
│
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## 🚀 Installation

### Prerequisites

- **Node.js** >= 16
- **npm** >= 8

That's it — no database, no Docker, no extra services.

### Steps

```bash
# 1. Install dependencies
npm install

# 2. (Optional) customise environment
cp .env.example .env
# edit .env to change PORT, CORS_ORIGIN, etc.

# 3. Start the server
npm start
```

You should see:

```
  ⚡ QueueStorm Ticket Classifier (in-memory)
  ✓ Listening on http://localhost:3000
  ✓ Health:    http://localhost:3000/health
  ✓ Dashboard: http://localhost:3000/dashboard
  ✓ Analytics: http://localhost:3000/analytics

  ℹ  All tickets live in process memory — restart wipes data.
```

Open **http://localhost:3000** in your browser.

---

## 🌐 Run in Browser — Step by Step

After `npm start`, open your browser to any of these URLs:

| URL | What you'll see |
|---|---|
| http://localhost:3000/ | **Landing page** — API docs + a live tester form |
| http://localhost:3000/dashboard | **Dashboard** — submit tickets, see history with badges |
| http://localhost:3000/analytics | **Analytics** — totals, distributions, fraud count |

### Try it in 60 seconds

1. Open **http://localhost:3000/dashboard**
2. Click any of the **Quick samples** buttons (Wrong transfer, Payment failed, Phishing, Refund)
3. Click **Classify ticket →**
4. See the result card with case type, severity, department, agent summary, confidence bar
5. Repeat with a few more samples
6. Open **http://localhost:3000/analytics** to see aggregated stats

### Toggle dark mode

Click the 🌙 / ☀️ button in the top-right of the navbar. Your preference is saved in `localStorage`.

---

## 🌐 API Documentation

### `GET /health`

Health-check endpoint.

```bash
curl http://localhost:3000/health
```

**Response 200**

```json
{
  "status": "healthy",
  "timestamp": "2026-06-25T10:30:00.000Z"
}
```

### `POST /sort-ticket`

Classifies a customer support ticket.

```bash
curl -X POST http://localhost:3000/sort-ticket \
  -H "Content-Type: application/json" \
  -d '{
    "ticket_id": "T-001",
    "channel": "app",
    "locale": "en",
    "message": "I sent 5000 taka to a wrong number this morning, please help me get it back"
  }'
```

**Response 200**

```json
{
  "ticket_id": "T-001",
  "case_type": "wrong_transfer",
  "severity": "high",
  "department": "dispute_resolution",
  "agent_summary": "Customer reports sending money to an incorrect recipient and requests assistance in recovering the funds.",
  "human_review_required": false,
  "confidence": 0.99
}
```

**Validation rules**

| Field | Type | Required | Notes |
|---|---|---|---|
| `ticket_id` | string | yes | Unique identifier |
| `channel` | string | yes | e.g. `app`, `web`, `phone`, `WhatsApp` |
| `locale` | string | yes | `en` |
| `message` | string | yes | Free text, ≤ 5000 chars |

### Helper endpoints (for the dashboard)

```bash
# List recent tickets
curl http://localhost:3000/tickets?limit=20

# Get analytics aggregations
curl http://localhost:3000/analytics
```

---

## 🧠 Classification Rules

### Case Type

| Case type | Trigger keywords |
|---|---|
| `wrong_transfer` | wrong number, sent to wrong account, wrong recipient, accidental transfer |
| `payment_failed` | payment failed, transaction failed, balance deducted, money deducted but not received |
| `refund_request` | refund, return money, cancel transaction, money back |
| `phishing_or_social_engineering` | OTP, PIN, password, scam, fraud, suspicious call |
| `other` | default fallback |

### Severity

- `critical` → phishing / social engineering
- `high`     → wrong_transfer, payment_failed
- `medium`   → refund_request with amount ≥ 10,000 taka
- `low`      → everything else

### Department

| Case type | Department |
|---|---|
| `wrong_transfer` | `dispute_resolution` |
| `payment_failed` | `payments_ops` |
| `refund_request` | `customer_support` |
| `phishing_or_social_engineering` | `fraud_risk` |
| `other` | `customer_support` |

### Human review

`true` when severity is `critical` OR case_type is `phishing_or_social_engineering`.

### Confidence

| Signal | Score range |
|---|---|
| Strong multi-keyword match | 0.90 – 0.99 |
| Moderate match | 0.75 – 0.91 |
| Weak / single keyword | 0.55 – 0.74 |
| No keyword match | 0.40 – 0.54 |

### Safety

The generated agent summary **never** asks the user for OTP, PIN, password, or full card numbers.

---

## 🧪 Run the Tests

```bash
npm test          # 10 unit tests (no server needed)
npm run test:e2e  # 30 HTTP integration tests (server must be running)
npm run test:all  # both
```

Expected: `10 passed · 0 failed` then `30 passed · 0 failed`.

---

## 🚢 Deployment

### Option A — Render / Railway / Fly.io (easiest, free HTTPS)

1. Push the repo to GitHub
2. Create a new Web Service
3. Build command: `npm install`
4. Start command: `npm start`
5. Set environment: `PORT=10000`, `CORS_ORIGIN=*` (or your domain)
6. HTTPS provided automatically

### Option B — Plain VPS (HTTPS via Nginx + Let's Encrypt)

```bash
# Install Node, Nginx, Certbot
sudo apt update && sudo apt install -y nodejs npm nginx certbot python3-certbot-nginx

# Clone & install
git clone <repo> /var/www/queuestorm
cd /var/www/queuestorm && npm install --production

# Create systemd service /etc/systemd/system/queuestorm.service
[Unit]
Description=QueueStorm Ticket Classifier
After=network.target

[Service]
WorkingDirectory=/var/www/queuestorm
ExecStart=/usr/bin/node server/server.js
Restart=always
EnvironmentFile=/var/www/queuestorm/.env
User=www-data

[Install]
WantedBy=multi-user.target

# Nginx config /etc/nginx/sites-available/queuestorm
server {
    listen 80;
    server_name yourdomain.com;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}

# Enable TLS
sudo certbot --nginx -d yourdomain.com

# Start
sudo systemctl enable --now queuestorm
```

### Option C — Docker

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "server/server.js"]
```

```bash
docker build -t queuestorm .
docker run -p 3000:3000 queuestorm
```

---

## 📜 License

MIT © 2026 — QueueStorm Warmup Participant
