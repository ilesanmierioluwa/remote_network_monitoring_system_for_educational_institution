# CampusWatch — Remote Network Monitoring System

A remote network monitoring system for **Delta State Polytechnic, Otefe-Oghara**
built per a phase-by-phase project spec. It pings routers/switches/access
points on the campus network, detects outages, correlates root causes, raises
incidents, alerts staff by email, and reports uptime/MTTR.

## Stack

- **Backend:** Node.js + Express + Socket.IO + MongoDB Atlas (`backend/`)
- **Frontend:** React + Vite + Tailwind CSS (`frontend/`)
- **Deployment:** Backend → Render, Frontend → Vercel (hybrid/cloud)

## Repo layout

```
backend/   Express API, scheduler, incident/alert engine, socket server
frontend/  React dashboard (Vite) talking to the Render API + live socket
agent/     On-premises monitoring agent (runs on the campus LAN)
```

## Architecture

This uses the **hybrid** model from the project spec:

- **Backend + dashboard on Render (cloud):** REST API, incident/alerts/report
  logic, MongoDB Atlas, live socket feed, and the Vercel dashboard.
- **On-premises agent (`agent/`):** runs on a machine **on the campus LAN** and
  does the real ICMP/TCP checks against private campus IPs (which Render cannot
  reach), then posts results to the backend over HTTPS with a shared token.

Without the agent, Render only sees publicly-reachable hosts (e.g. `1.1.1.1`,
`8.8.8.8`); campus devices need the on-campus agent. See `agent/README.md`.
backend/   Express API, scheduler, incident/alert/report logic, socket server
frontend/  React dashboard (Vite) talking to the backend API + live socket
```

## Run locally

```bash
# Backend (http://localhost:4000)
cd backend && npm install && cp .env.example .env   # fill real env vars
npm run dev

# Frontend (http://localhost:5173)
cd frontend && npm install && npm run dev
```

Vite proxies `/api` and `/socket.io` to the backend during development.

## Deploy

- **Backend → Render:** `backend/render.yaml` (or dashboard setup). See
  `backend/README.md`.
- **Frontend → Vercel:** see `frontend/README.md`. Import the `frontend/`
  directory, set `VITE_API_BASE` to your Render URL.

## Key endpoints (all under `/api`, JWT-protected except `/auth/login`)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/auth/login` | sign in |
| GET | `/dashboard/summary` | overview figures |
| GET/POST | `/devices` | list / register devices |
| POST | `/devices/bulk-import` | bulk CSV import |
| PATCH/DELETE | `/devices/:id` | update / delete device |
| GET | `/devices/:id/checks` | check history |
| GET | `/devices/:id/stats` | uptime / response / MTTR per device |
| GET/POST | `/devices/:id/maintenance-windows` | schedule maintenance |
| GET/PATCH | `/incidents` | list incidents; acknowledge / resolve |
| GET | `/reports/uptime`, `/reports/mttr` | uptime % and MTTR reports |
| GET | `/locations` | campus locations |
| GET, POST | `/agent/devices`, `/agent/check-results` | agent-auth (X-Agent-Token) device list + result submission |

## Notes

- Live ICMP can only reach devices on the same (campus) network; public hosts
  like `1.1.1.1` / `8.8.8.8` are used to smoke-test from a public cloud host.
- Email alerts use Brevo (the sender IP must be authorised in Brevo if IP
  restriction is enabled).