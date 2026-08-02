# CampusWatch On-Premises Agent

Runs the **real** ICMP/TCP checks against campus devices and reports them to
the cloud (Render) backend. This is the "hybrid" half of the architecture:
the backend + dashboard live on Render and can't reach campus private IPs, so
this agent — running on a machine **connected to the campus LAN** — does the
actual monitoring and forwards results over HTTPS.

```
Campus LAN (agent)                Cloud (Render)
   agent.js  ──HTTPS──►   /api/agent/check-results
       │                            │ stores, opens incidents,
       └─ real ICMP/TCP             │ sends Brevo emails, socket feed
```

## When you need this

The monitored devices sit on private campus IPs (e.g. `192.168.42.x`). A public
Render server has no network route to them, so **without this agent** campus
devices would always read `Down` from Render. Run the agent on any always-on
PC on the campus network (ICT server room recommended).

> If you don't have access to the institution's PC, you can still run this from
> your own machine whenever you're on campus, or ask a campus admin to run it.

## Setup

```bash
cd agent
npm install
cp .env.example .env    # fill in
npm start
```

## Configuration (`.env`)

| Var | Purpose |
|-----|---------|
| `AGENT_API_BASE` | Backend base URL, e.g. `https://campuswatch-api.onrender.com` |
| `AGENT_TOKEN` | Shared secret — **must** match `AGENT_TOKEN` set on the backend (Render) |
| `AGENT_POLL_INTERVAL_MS` | How often the agent checks (default 10000 ms) |
| `AGENT_DEVICE_ALLOWLIST` | Optional. Limit to specific device `_id`s or IPs, comma-separated |

## How it works

1. Every poll interval, the agent calls `GET /api/agent/devices` and gets the
   active device list, filtered by `AGENT_DEVICE_ALLOWLIST`.
2. For each device it runs the real check (ICMP via the `ping` package, with a
   TCP fallback to a configured port) and records success / latency.
3. It posts all results as one batch to `POST /api/agent/check-results`.
4. The backend stores them, runs the incident logic (thresholds, correlation,
   maintenance windows), and live-updates the dashboard + alerts.

## Run it permanently (campus PC)

- **Linux (systemd):** a template `campuswatch-agent.service` is provided.
- **Windows:** create a Scheduled Task that runs `node C:\path\agent.js`.
- **Any:** `nohup node agent.js &` or run inside Docker.

The agent keeps polling even if a call fails, so it self-heals when the campus
PC or the network briefly drops.