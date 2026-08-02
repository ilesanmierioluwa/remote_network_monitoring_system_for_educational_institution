const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');

const FLAPPING_WINDOW_MS = 10 * 60 * 1000;
const FLAPPING_MIN_OPENS = 3;
const FLAPPING_STABILIZE_SUCCESSES = 5;
const CORRELATION_WINDOW_MS = 5 * 60 * 1000;

let emitHandler = null;
let alertHandler = null;

function setEmitHandler(handler) {
  emitHandler = handler;
}

function setAlertHandler(handler) {
  alertHandler = handler;
}

function emit(event, payload) {
  if (emitHandler) {
    emitHandler(event, payload);
  }
}

function severityForDevice(device) {
  switch (device.type) {
    case 'router':
      return 'critical';
    case 'switch':
      return 'major';
    case 'server':
      return 'critical';
    case 'access_point':
      return 'major';
    default:
      return 'minor';
  }
}

function pushStatusHistory(device, entry) {
  const history = Array.isArray(device.statusChangeHistory) ? device.statusChangeHistory : [];
  history.push({ status: entry.status, at: entry.at || new Date() });
  const maxEntries = 50;
  return history.slice(-maxEntries);
}

function countOpensInWindow(device, now) {
  const history = Array.isArray(device.statusChangeHistory) ? device.statusChangeHistory : [];
  const windowStart = new Date(now.getTime() - FLAPPING_WINDOW_MS);
  return history.filter(
    (h) => h.status === 'incident_opened' && new Date(h.at) >= windowStart
  ).length;
}

async function findOpenIncident(deviceId) {
  const incidents = getCollection('incidents');
  return incidents.findOne({ deviceId: new ObjectId(deviceId), status: { $ne: 'resolved' } });
}

async function isInMaintenanceWindow(deviceId, now = new Date()) {
  const windows = getCollection('maintenanceWindows');
  return windows.findOne({
    deviceId: new ObjectId(deviceId),
    startAt: { $lte: now },
    endAt: { $gte: now },
  });
}

async function createMaintenanceWindow({ deviceId, startAt, endAt, reason, createdByUserId }) {
  const windows = getCollection('maintenanceWindows');
  const now = new Date();
  if (startAt >= endAt) {
    const err = new Error('startAt must be before endAt');
    err.status = 400;
    throw err;
  }
  const doc = {
    deviceId: new ObjectId(deviceId),
    startAt: new Date(startAt),
    endAt: new Date(endAt),
    reason: reason || '',
    createdByUserId: createdByUserId ? new ObjectId(createdByUserId) : null,
    createdAt: now,
  };
  const res = await windows.insertOne(doc);
  return windows.findOne({ _id: res.insertedId });
}

async function deleteMaintenanceWindow(windowId) {
  const windows = getCollection('maintenanceWindows');
  return windows.deleteOne({ _id: new ObjectId(windowId) });
}

async function openIncident(device, result) {
  const incidents = getCollection('incidents');
  const now = new Date();

  const existing = await findOpenIncident(device._id);
  if (existing) {
    return existing;
  }

  const opensInWindow = countOpensInWindow(device, now) + 1;
  const isFlapping = opensInWindow >= FLAPPING_MIN_OPENS;

  const incident = {
    deviceId: device._id,
    status: 'open',
    severity: severityForDevice(device),
    isRootCause: false,
    correlatedChildIncidentIds: [],
    parentIncidentId: null,
    detectedAt: now,
    acknowledgedAt: null,
    acknowledgedByUserId: null,
    resolvedAt: null,
    downtimeDurationSeconds: null,
    timeline: [],
  };

  const update = { $set: {} };

  if (isFlapping) {
    incident.severity = 'minor';
    incident.timeline.push({
      timestamp: now,
      event: 'opened',
      note: `Flapping detected: incident opened ${opensInWindow} times within the last 10 minutes.`,
      byUserId: null,
    });
    update.$set.currentStatus = 'flapping';
    update.$set.flappingStableCount = 0;
  } else {
    incident.timeline.push({
      timestamp: now,
      event: 'opened',
      note: `Device unreachable after ${device.consecutiveFailuresForIncident} consecutive failures${result.errorMessage ? ` (${result.errorMessage})` : ''}.`,
      byUserId: null,
    });
    update.$set.currentStatus = 'down';
    update.$set.consecutiveFailureCount = device.consecutiveFailureCount + 1;
    update.$set.consecutiveSuccessCount = 0;
  }

  const inserted = await incidents.insertOne(incident);
  incident._id = inserted.insertedId;

  update.$set.statusChangeHistory = pushStatusHistory(device, { status: 'incident_opened', at: now });

  const devices = getCollection('devices');
  await devices.updateOne({ _id: device._id }, update);

  await correlateChildIncident(device, incident);

  emit('incident:opened', incident);

  if (alertHandler) {
    await alertHandler('incident:opened', { incident, device });
  }

  return incident;
}

async function correlateChildIncident(device, incident) {
  if (!device.parentDeviceId) {
    return;
  }

  const incidents = getCollection('incidents');
  const now = new Date();

  const parentIncident = await incidents.findOne({
    deviceId: new ObjectId(device.parentDeviceId),
    status: { $ne: 'resolved' },
    detectedAt: { $gte: new Date(now.getTime() - CORRELATION_WINDOW_MS) },
  });

  if (!parentIncident) {
    return;
  }

  await incidents.updateOne(
    { _id: incident._id },
    { $set: { parentIncidentId: parentIncident._id } }
  );
  incident.parentIncidentId = parentIncident._id;

  await incidents.updateOne(
    { _id: parentIncident._id },
    {
      $set: { isRootCause: true },
      $addToSet: { correlatedChildIncidentIds: incident._id },
      $push: {
        timeline: {
          timestamp: now,
          event: 'correlated',
          note: `Child device incident ${incident._id.toString()} grouped under this root cause.`,
          byUserId: null,
        },
      },
    }
  );

  await incidents.updateOne(
    { _id: incident._id },
    {
      $push: {
        timeline: {
          timestamp: now,
          event: 'correlated',
          note: `Grouped under parent incident ${parentIncident._id.toString()}.`,
          byUserId: null,
        },
      },
    }
  );

  emit('incident:correlated', {
    rootIncidentId: parentIncident._id,
    childIncidentId: incident._id,
  });

  if (alertHandler) {
    await alertHandler('incident:correlated', { parentIncident, childIncident: incident });
  }
}

async function resolveIncident(device, result, note) {
  const incidents = getCollection('incidents');
  const existing = await findOpenIncident(device._id);
  if (!existing) {
    return null;
  }

  const now = new Date();
  const downtimeDurationSeconds = Math.max(
    0,
    Math.floor((now.getTime() - new Date(existing.detectedAt).getTime()) / 1000)
  );

  const timeline = Array.isArray(existing.timeline) ? existing.timeline : [];
  timeline.push({
    timestamp: now,
    event: 'resolved',
    note:
      note ||
      `Auto-resolved after ${device.consecutiveSuccessesForResolve} consecutive successes. Downtime ${downtimeDurationSeconds}s.`,
    byUserId: null,
  });

  await incidents.updateOne(
    { _id: existing._id },
    {
      $set: {
        status: 'resolved',
        resolvedAt: now,
        downtimeDurationSeconds,
        timeline,
      },
    }
  );

  const resolved = await incidents.findOne({ _id: existing._id });

  const devices = getCollection('devices');
  const status = result.responseTimeMs != null && result.responseTimeMs > device.responseTimeThresholdMs
    ? 'degraded'
    : 'up';
  await devices.updateOne(
    { _id: device._id },
    {
      $set: {
        currentStatus: status,
        consecutiveSuccessCount: device.consecutiveSuccessCount + 1,
        consecutiveFailureCount: 0,
        statusChangeHistory: pushStatusHistory(device, { status: 'incident_resolved', at: now }),
      },
      $unset: { flappingStableCount: '' },
    }
  );

  emit('incident:resolved', resolved);

  if (alertHandler) {
    await alertHandler('incident:resolved', { incident: resolved, device });
  }

  return resolved;
}

async function processCheckResult(device, result) {
  const devices = getCollection('devices');
  const now = new Date();

  if (result.success) {
    const nextSuccessCount = (device.consecutiveSuccessCount || 0) + 1;
    const status =
      result.responseTimeMs != null && result.responseTimeMs > device.responseTimeThresholdMs
        ? 'degraded'
        : 'up';

    if (device.currentStatus === 'flapping') {
      const stableCount = (device.flappingStableCount || 0) + 1;
      if (stableCount >= FLAPPING_STABILIZE_SUCCESSES) {
        await resolveIncident(device, result, `Flapping stabilized after ${stableCount} consecutive successes.`);
        await devices.updateOne(
          { _id: device._id },
          { $set: { currentStatus: 'up', flappingStableCount: 0 } }
        );
      } else {
        await devices.updateOne(
          { _id: device._id },
          { $set: { flappingStableCount: stableCount, consecutiveSuccessCount: nextSuccessCount, consecutiveFailureCount: 0 } }
        );
      }
      return;
    }

    if (nextSuccessCount >= device.consecutiveSuccessesForResolve) {
      await resolveIncident(device, result);
      await devices.updateOne(
        { _id: device._id },
        { $set: { currentStatus: status, consecutiveSuccessCount: nextSuccessCount, consecutiveFailureCount: 0 } }
      );
    } else {
      await devices.updateOne(
        { _id: device._id },
        {
          $set: {
            currentStatus: status,
            consecutiveSuccessCount: nextSuccessCount,
            consecutiveFailureCount: 0,
          },
        }
      );
    }
    return;
  }

  const nextFailureCount = (device.consecutiveFailureCount || 0) + 1;
  const maintenanceWindow = await isInMaintenanceWindow(device._id, now);
  if (maintenanceWindow) {
    await devices.updateOne(
      { _id: device._id },
      { $set: { currentStatus: 'maintenance', consecutiveFailureCount: 0, consecutiveSuccessCount: 0 } }
    );
    return;
  }

  await devices.updateOne(
    { _id: device._id },
    { $set: { consecutiveFailureCount: nextFailureCount, consecutiveSuccessCount: 0 } }
  );

  if (nextFailureCount >= device.consecutiveFailuresForIncident) {
    await openIncident({ ...device, consecutiveFailureCount: nextFailureCount }, result);
  } else {
    await devices.updateOne(
      { _id: device._id },
      { $set: { currentStatus: 'unknown' } }
    );
  }
}

module.exports = {
  processCheckResult,
  setEmitHandler,
  setAlertHandler,
  findOpenIncident,
  isInMaintenanceWindow,
  createMaintenanceWindow,
  deleteMaintenanceWindow,
};
