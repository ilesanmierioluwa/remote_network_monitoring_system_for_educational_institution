# CampusWatch Backend

Node.js/Express backend for the CampusWatch remote network monitoring system.
Performs real ICMP/TCP checks against monitored devices, manages incidents,
alerts via Brevo email, and exposes a REST + Socket.IO API for the React
frontend. Data is stored in MongoDB Atlas.

## Local development

```bash
npm install
# copy .env.example -> .env  and fill in real values
npm run dev        # node --watch src/server.js
npm run start      # production run
node scripts/seedDemo.js   # optional: admin user + sample locations/devices
node scripts/createAdmin.js# handy way to seed an admin user
```

Health check: `GET /api/health`

## Environment variables (see `.env.example`)

| Var | Required | Purpose |
|-----|----------|---------|
| `MONGODB_URI` | yes | MongoDB Atlas connection string |
| `JWT_SECRET` | yes | Secret used to sign login tokens |
| `BREVO_API_KEY` | no | Brevo API key for email alerts (skips alerts if unset) |
| `BREVO_SENDER_EMAIL` | no | Verified sender address |
| `ESCALATION_WINDOW_MINUTES` | no | Escalation threshold (default 30) |
| `PORT` | no | Port (Render sets this automatically) |

> **CORS is open to any origin** (`*`). No origin environment variable is
> required. If you later want to restrict it, add a whitelist in
> `src/server.js` (REST) and `src/sockets/socketHandlers.js`.

## Deploying to Render

1. In Render, create a new **Web Service**.
2. Point it at your GitHub repo, set **Root Directory** to `backend`.
3. Build command: `npm install` — Start command: `node src/server.js`.
4. Set the environment variables above (MongoDB Atlas URI, a strong JWT secret,
   and your Brevo key). Render injects `PORT` automatically. CORS is open (`*`),
   so no origin variable is needed.
5. Health check path: `/api/health`.

A `render.yaml` blueprint is included as an alternative to dashboard setup:
the secrets (`MONGODB_URI`, `JWT_SECRET`, `BREVO_*`) are marked `sync: false`
so you set them in the Render dashboard. CORS is open, so no origin variable
is required.

## Important deployment caveats

The monitored devices sit on Delta State Polytechnic's internal campus LAN with
**private IPs** (e.g. `192.168.42.x`). A public cloud host like Render has no
network route to those addresses, so ICMP/TCP checks against campus devices
will fail if run only from Render.

Per the project architecture, real checks must run from a machine on the campus
LAN. For cloud-only dashboards, reachable public hosts (e.g. `1.1.1.1`,
`8.8.8.8`) verify the pipeline works; campus-device visibility requires the
on-premise agent (the recommended deployment is on-premise/hybrid).

## Smoke test

```bash
node scripts/manualCheck.js   # real ICMP + TCP against sample targets
```