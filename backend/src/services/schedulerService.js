const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');
const { runDeviceCheck } = require('./checkEngine/runCheck');

const MIN_INTERVAL_SECONDS = 5;
const MAX_INTERVAL_SECONDS = 24 * 60 * 60;
const INITIAL_RUN_DELAY_MS = 500;

const timers = new Map();
let onCheckResultHandler = null;

function normalizeInterval(device) {
  const base = Number(device.checkIntervalSeconds) || 60;
  return Math.max(MIN_INTERVAL_SECONDS, Math.min(base, MAX_INTERVAL_SECONDS));
}

function stopTimer(deviceId) {
  const key = deviceId.toString();
  const entry = timers.get(key);
  if (entry) {
    clearTimeout(entry.timeout);
    timers.delete(key);
  }
}

async function loadDevice(deviceId) {
  const devices = getCollection('devices');
  return devices.findOne({ _id: new ObjectId(deviceId) });
}

async function runCheck(deviceId) {
  const device = await loadDevice(deviceId);
  if (!device || !device.isActive) {
    stopTimer(deviceId);
    return null;
  }

  const result = await runDeviceCheck(device);

  const checkResults = getCollection('checkResults');
  await checkResults.insertOne({
    deviceId: device._id,
    checkedAt: new Date(),
    methodUsed: result.methodUsed,
    success: result.success,
    responseTimeMs: result.responseTimeMs,
    errorMessage: result.errorMessage,
  });

  const devices = getCollection('devices');
  await devices.updateOne(
    { _id: device._id },
    { $set: { lastCheckedAt: new Date() } }
  );

  console.log(
    `[scheduler] ${device.name} -> success=${result.success} method=${result.methodUsed} ms=${result.responseTimeMs ?? '-'}`
  );

  if (onCheckResultHandler) {
    await onCheckResultHandler(device, result);
  }

  return result;
}

function scheduleDevice(device) {
  const key = device._id.toString();
  stopTimer(key);

  const intervalMs = normalizeInterval(device) * 1000;
  const scheduleNext = () => {
    const entry = timers.get(key);
    if (!entry) return;
    entry.timeout = setTimeout(tick, intervalMs);
    entry.timeout.unref && entry.timeout.unref();
  };

  const tick = async () => {
    const entry = timers.get(key);
    if (!entry) return;
    entry.running = true;
    try {
      await runCheck(device._id);
    } catch (err) {
      console.error(`[scheduler] ERROR ${device.name}: ${err.message}`);
    } finally {
      const entryAfter = timers.get(key);
      if (entryAfter) {
        entryAfter.running = false;
        scheduleNext();
      }
    }
  };

  timers.set(key, { deviceId: device._id, running: false, timeout: null });
  const entry = timers.get(key);
  entry.timeout = setTimeout(tick, INITIAL_RUN_DELAY_MS);
  entry.timeout.unref && entry.timeout.unref();
}

async function startScheduler() {
  const devices = getCollection('devices');
  const active = await devices.find({ isActive: true }).toArray();
  for (const device of active) {
    scheduleDevice(device);
  }
  console.log(`[scheduler] scheduled ${active.length} active device(s)`);
  return active.length;
}

function stopScheduler() {
  for (const key of timers.keys()) {
    stopTimer(key);
  }
}

async function rescheduleDevice(deviceId) {
  const device = await loadDevice(deviceId);
  if (device && device.isActive) {
    scheduleDevice(device);
  } else {
    stopTimer(deviceId);
  }
}

function setOnCheckResult(handler) {
  onCheckResultHandler = handler;
}

module.exports = {
  startScheduler,
  stopScheduler,
  rescheduleDevice,
  stopTimer,
  setOnCheckResult,
};
