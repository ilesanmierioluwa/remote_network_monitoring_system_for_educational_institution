const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');
const { handleCheckResult } = require('../services/resultService');
const { logAction } = require('../services/auditService');

async function getAgentDevices(req, res) {
  const devices = await getCollection('devices')
    .find({ isActive: true })
    .toArray();

  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const result = devices.map((d) => ({
    deviceId: d._id,
    name: d.name,
    ipAddress: d.ipAddress,
    type: d.type,
    checkMethods: d.checkMethods,
    checkIntervalSeconds: d.checkIntervalSeconds,
    locationName: d.locationId ? (locationMap.get(d.locationId.toString()) || {}).name : null,
  }));

  return res.json({ devices: result });
}

async function submitCheckResults(req, res) {
  const body = req.body || {};
  const results = Array.isArray(body.results) ? body.results : [];

  if (results.length === 0) {
    return res.status(400).json({ error: 'results array is required' });
  }

  const devices = getCollection('devices');
  const processed = [];
  const errors = [];

  for (const item of results) {
    const deviceId = item && item.deviceId;
    if (!deviceId || !ObjectId.isValid(deviceId)) {
      errors.push({ deviceId, reason: 'invalid deviceId' });
      continue;
    }

    const device = await devices.findOne({ _id: new ObjectId(deviceId) });
    if (!device || !device.isActive) {
      errors.push({ deviceId, reason: 'unknown or inactive device' });
      continue;
    }

    const result = {
      methodUsed: item.methodUsed || null,
      success: Boolean(item.success),
      responseTimeMs: item.responseTimeMs != null ? item.responseTimeMs : null,
      errorMessage: item.errorMessage || null,
      source: 'agent',
    };

    try {
      await handleCheckResult(device, result);
      processed.push({ deviceId: deviceId.toString(), name: device.name, success: result.success, methodUsed: result.methodUsed });
    } catch (err) {
      errors.push({ deviceId: deviceId.toString(), reason: err.message });
    }
  }

  await logAction({
    actorUserId: null,
    action: 'agent.checkResults',
    targetType: 'device',
    targetId: null,
    details: { processed: processed.length, failed: errors.length },
  });

  return res.json({ processed, errors, processedCount: processed.length, failedCount: errors.length });
}

module.exports = { getAgentDevices, submitCheckResults };