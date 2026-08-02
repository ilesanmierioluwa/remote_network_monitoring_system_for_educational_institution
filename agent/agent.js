'use strict';

const axios = require('axios');
const { checkDevice, sleep } = require('./checker');

const dotenv = require('dotenv');
dotenv.config();

const API_BASE = (process.env.AGENT_API_BASE || 'http://localhost:4000').replace(/\/$/, '');
const AGENT_TOKEN = process.env.AGENT_TOKEN;
const POLL_INTERVAL_MS = (Number(process.env.AGENT_POLL_INTERVAL_MS) || 10000);
const CHECK_CONCURRENCY = Number(process.env.AGENT_CONCURRENCY) || 20;

if (!AGENT_TOKEN) {
  console.error('AGENT_TOKEN is required (set in .env or environment).');
  process.exit(1);
}

const client = axios.create({
  headers: { 'x-agent-token': AGENT_TOKEN },
  timeout: 15000,
});
client.interceptors.response.use(
  (r) => r,
  (err) => {
    const status = err.response && err.response.status;
    const msg = (err.response && err.response.data && err.response.data.error) || err.message;
    return Promise.reject(new Error(`HTTP ${status || 'ERR'}: ${msg}`));
  }
);

async function fetchAssignedDevices() {
  const { data } = await client.get(`${API_BASE}/api/agent/devices`);
  const listed = (data && data.devices) || [];
  const allowlist = (process.env.AGENT_DEVICE_ALLOWLIST || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowlist.length === 0) return listed;
  return listed.filter((d) => allowlist.includes(d.deviceId) || allowlist.includes(d.ipAddress));
}

async function submit(results) {
  if (results.length === 0) return;
  const { data } = await client.post(`${API_BASE}/api/agent/check-results`, { results });
  console.log(`[agent] submitted ${data.processedCount} ok, ${data.failedCount} failed`);
}

async function runCycle() {
  let listed;
  try {
    listed = await fetchAssignedDevices();
  } catch (err) {
    console.error(`[agent] could not fetch devices: ${err.message}`);
    return;
  }

  if (listed.length === 0) {
    console.log('[agent] no devices assigned to this agent.');
    return;
  }

  const results = await Promise.allSettled(
    listed.map(async (device) => {
      try {
        const r = await checkDevice(device);
        console.log(
          `[agent] ${device.name || device.deviceId} (${device.ipAddress}) -> success=${r.success} method=${r.methodUsed} ms=${r.responseTimeMs ?? '-'}`
        );
        return {
          deviceId: device.deviceId,
          success: r.success,
          methodUsed: r.methodUsed,
          responseTimeMs: r.responseTimeMs,
          errorMessage: r.errorMessage,
        };
      } catch (err) {
        console.error(`[agent] check error ${device.ipAddress}: ${err.message}`);
        return {
          deviceId: device.deviceId,
          success: false,
          methodUsed: null,
          responseTimeMs: null,
          errorMessage: err.message,
        };
      }
    })
  );

  await submit(results.map((r) => (r.status === 'fulfilled' ? r.value : null)).filter(Boolean));
}

async function main() {
  console.log(`[agent] CampusWatch agent starting. API: ${API_BASE}`);
  while (true) {
    try {
      await runCycle();
    } catch (err) {
      console.error(`[agent] cycle error: ${err.message}`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

main().catch((err) => {
  console.error(`[agent] fatal: ${err.message}`);
  process.exit(1);
});