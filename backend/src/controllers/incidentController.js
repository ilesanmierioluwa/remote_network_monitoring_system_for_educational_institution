const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');
const { logAction } = require('../services/auditService');

function isObjectId(value) {
  return ObjectId.isValid(value) && String(new ObjectId(value)) === String(value);
}

async function listIncidents(req, res) {
  const { status, deviceId, locationId, limit = 100 } = req.query;
  const filter = {};

  if (status) {
    if (status === 'open') filter.status = { $in: ['open', 'acknowledged'] };
    else if (status === 'acknowledged') filter.status = 'acknowledged';
    else if (status === 'resolved') filter.status = 'resolved';
    else return res.status(400).json({ error: 'status must be open, acknowledged, or resolved' });
  }

  if (deviceId) {
    if (!isObjectId(deviceId)) return res.status(400).json({ error: 'invalid deviceId' });
    filter.deviceId = new ObjectId(deviceId);
  }

  if (locationId) {
    if (!isObjectId(locationId)) return res.status(400).json({ error: 'invalid locationId' });
    const devices = await getCollection('devices').find({ locationId: new ObjectId(locationId) }).toArray();
    filter.deviceId = { $in: devices.map((d) => d._id) };
  }

  const incidents = await getCollection('incidents')
    .find(filter)
    .sort({ detectedAt: -1 })
    .limit(Math.min(Number(limit) || 100, 500))
    .toArray();

  const deviceIds = [...new Set(incidents.map((i) => i.deviceId.toString()))];
  const devices = await getCollection('devices')
    .find({ _id: { $in: deviceIds.map((id) => new ObjectId(id)) } })
    .toArray();
  const deviceMap = new Map(devices.map((d) => [d._id.toString(), d]));

  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const result = incidents.map((incident) => {
    const device = deviceMap.get(incident.deviceId.toString());
    const location = device && device.locationId ? locationMap.get(device.locationId.toString()) : null;
    return {
      ...incident,
      deviceName: device ? device.name : null,
      deviceType: device ? device.type : null,
      deviceIp: device ? device.ipAddress : null,
      locationName: location ? location.name : null,
    };
  });

  return res.json(result);
}

async function acknowledgeIncident(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid incident id' });

  const incidents = getCollection('incidents');
  const incident = await incidents.findOne({ _id: new ObjectId(id) });
  if (!incident) return res.status(404).json({ error: 'Incident not found' });
  if (incident.status === 'resolved') {
    return res.status(409).json({ error: 'Incident is already resolved' });
  }

  const timeline = Array.isArray(incident.timeline) ? incident.timeline : [];
  timeline.push({
    timestamp: new Date(),
    event: 'acknowledged',
    note: `Acknowledged by ${req.user.name}`,
    byUserId: req.user._id,
  });

  await incidents.updateOne(
    { _id: incident._id },
    {
      $set: {
        status: 'acknowledged',
        acknowledgedAt: new Date(),
        acknowledgedByUserId: req.user._id,
        timeline,
      },
    }
  );

  const updated = await incidents.findOne({ _id: incident._id });

  await logAction({
    actorUserId: req.user._id,
    action: 'incident.acknowledge',
    targetType: 'incident',
    targetId: incident._id,
    details: { deviceId: incident.deviceId.toString() },
  });

  return res.json(updated);
}

async function resolveIncident(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid incident id' });

  const incidents = getCollection('incidents');
  const incident = await incidents.findOne({ _id: new ObjectId(id) });
  if (!incident) return res.status(404).json({ error: 'Incident not found' });
  if (incident.status === 'resolved') {
    return res.status(409).json({ error: 'Incident is already resolved' });
  }

  const now = new Date();
  const downtimeDurationSeconds = Math.max(
    0,
    Math.floor((now.getTime() - new Date(incident.detectedAt).getTime()) / 1000)
  );

  const timeline = Array.isArray(incident.timeline) ? incident.timeline : [];
  timeline.push({
    timestamp: now,
    event: 'resolved',
    note: `Manually resolved by ${req.user.name}. Downtime ${downtimeDurationSeconds}s.`,
    byUserId: req.user._id,
  });

  await incidents.updateOne(
    { _id: incident._id },
    {
      $set: {
        status: 'resolved',
        resolvedAt: now,
        downtimeDurationSeconds,
        timeline,
      },
    }
  );

  const updated = await incidents.findOne({ _id: incident._id });

  const device = await getCollection('devices').findOne({ _id: incident.deviceId });
  if (device && device.currentStatus === 'down') {
    await getCollection('devices').updateOne(
      { _id: device._id },
      { $set: { currentStatus: 'unknown', consecutiveFailureCount: 0, consecutiveSuccessCount: 0 } }
    );
  }

  await logAction({
    actorUserId: req.user._id,
    action: 'incident.resolve',
    targetType: 'incident',
    targetId: incident._id,
    details: { deviceId: incident.deviceId.toString(), downtimeDurationSeconds },
  });

  return res.json(updated);
}

module.exports = { listIncidents, acknowledgeIncident, resolveIncident };
