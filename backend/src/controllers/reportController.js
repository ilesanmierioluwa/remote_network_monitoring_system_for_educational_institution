const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');

function parseRange(range) {
  const match = String(range || '30d').match(/^(\d+)([mhd])$/);
  if (!match) return null;
  const [, num, unit] = match;
  const multipliers = { m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 };
  return Number(num) * multipliers[unit];
}

function isObjectId(value) {
  return ObjectId.isValid(value) && String(new ObjectId(value)) === String(value);
}

async function getDeviceStats(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const rangeMs = parseRange(req.query.range);
  if (!rangeMs) return res.status(400).json({ error: 'Invalid range (use e.g. 7d, 24h, 30d)' });

  const filter = { deviceId: new ObjectId(id) };
  if (rangeMs) filter.checkedAt = { $gte: new Date(Date.now() - rangeMs) };

  const checks = await getCollection('checkResults').find(filter).toArray();
  const total = checks.length;
  const successful = checks.filter((c) => c.success).length;
  const uptimePercent = total > 0 ? (successful / total) * 100 : null;

  const responseTimes = checks
    .filter((c) => c.success && typeof c.responseTimeMs === 'number')
    .map((c) => c.responseTimeMs);
  const avgResponseTimeMs = responseTimes.length
    ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
    : null;

  const incidents = await getCollection('incidents').find({
    deviceId: new ObjectId(id),
    status: 'resolved',
    resolvedAt: { $gte: new Date(Date.now() - rangeMs) },
  }).toArray();
  const totalDowntimeSeconds = incidents.reduce(
    (sum, i) => sum + (i.downtimeDurationSeconds || 0),
    0
  );
  const mttrSeconds = incidents.length ? totalDowntimeSeconds / incidents.length : null;

  return res.json({
    deviceId: id,
    range: req.query.range,
    checkCount: total,
    successfulChecks: successful,
    failedChecks: total - successful,
    uptimePercent: uptimePercent === null ? null : Number(uptimePercent.toFixed(2)),
    avgResponseTimeMs: avgResponseTimeMs === null ? null : Number(avgResponseTimeMs.toFixed(2)),
    incidentCount: incidents.length,
    mttrSeconds: mttrSeconds === null ? null : Math.round(mttrSeconds),
  });
}

async function mttrReport(req, res) {
  const rangeMs = parseRange(req.query.range);
  if (!rangeMs) return res.status(400).json({ error: 'Invalid range (use e.g. 7d, 24h, 30d)' });

  const start = new Date(Date.now() - rangeMs);
  const incidents = await getCollection('incidents').find({
    status: 'resolved',
    resolvedAt: { $gte: start },
  }).toArray();

  const devices = await getCollection('devices').find({}).toArray();
  const deviceMap = new Map(devices.map((d) => [d._id.toString(), d]));

  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const byDevice = new Map();
  for (const incident of incidents) {
    const device = deviceMap.get(incident.deviceId.toString());
    if (!device) continue;
    const entry = byDevice.get(device._id.toString()) || { deviceId: device._id, name: device.name, locationId: device.locationId, count: 0, totalDowntimeSeconds: 0 };
    entry.count += 1;
    entry.totalDowntimeSeconds += incident.downtimeDurationSeconds || 0;
    byDevice.set(device._id.toString(), entry);
  }

  const deviceRows = [...byDevice.values()].map((e) => ({
    deviceId: e.deviceId,
    name: e.name,
    locationId: e.locationId,
    locationName: e.locationId ? (locationMap.get(e.locationId.toString()) || {}).name : null,
    incidentCount: e.count,
    mttrSeconds: Math.round(e.totalDowntimeSeconds / e.count),
  }));

  const byLocation = new Map();
  for (const row of deviceRows) {
    const key = row.locationId ? row.locationId.toString() : 'unassigned';
    const entry = byLocation.get(key) || { locationId: row.locationId, locationName: row.locationName || 'Unassigned', incidentCount: 0, totalMttrSeconds: 0 };
    entry.incidentCount += row.incidentCount;
    entry.totalMttrSeconds += row.mttrSeconds * row.incidentCount;
    byLocation.set(key, entry);
  }
  const locationRows = [...byLocation.values()].map((e) => ({
    locationId: e.locationId,
    locationName: e.locationName,
    incidentCount: e.incidentCount,
    mttrSeconds: e.incidentCount ? Math.round(e.totalMttrSeconds / e.incidentCount) : null,
  }));

  return res.json({
    range: req.query.range,
    byDevice: deviceRows.sort((a, b) => b.mttrSeconds - a.mttrSeconds),
    byLocation: locationRows.sort((a, b) => b.mttrSeconds - a.mttrSeconds),
  });
}

async function uptimeReport(req, res) {
  const rangeMs = parseRange(req.query.range);
  if (!rangeMs) return res.status(400).json({ error: 'Invalid range (use e.g. 7d, 24h, 30d)' });

  const start = new Date(Date.now() - rangeMs);
  const devices = await getCollection('devices').find({ isActive: true }).toArray();
  const deviceIds = devices.map((d) => d._id);

  const checks = await getCollection('checkResults').find({
    deviceId: { $in: deviceIds },
    checkedAt: { $gte: start },
  }).toArray();

  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const statsByDevice = new Map();
  for (const check of checks) {
    const entry = statsByDevice.get(check.deviceId.toString()) || { total: 0, successful: 0 };
    entry.total += 1;
    if (check.success) entry.successful += 1;
    statsByDevice.set(check.deviceId.toString(), entry);
  }

  const deviceRows = devices.map((d) => {
    const s = statsByDevice.get(d._id.toString()) || { total: 0, successful: 0 };
    return {
      deviceId: d._id,
      name: d.name,
      type: d.type,
      ipAddress: d.ipAddress,
      locationId: d.locationId,
      locationName: d.locationId ? (locationMap.get(d.locationId.toString()) || {}).name : null,
      checkCount: s.total,
      uptimePercent: s.total ? Number(((s.successful / s.total) * 100).toFixed(2)) : null,
    };
  });

  const byLocation = new Map();
  for (const row of deviceRows) {
    const key = row.locationId ? row.locationId.toString() : 'unassigned';
    const entry = byLocation.get(key) || { locationId: row.locationId, locationName: row.locationName || 'Unassigned', total: 0, successful: 0 };
    entry.total += row.checkCount;
    entry.successful += row.checkCount * (row.uptimePercent || 0) / 100;
    byLocation.set(key, entry);
  }
  const locationRows = [...byLocation.values()].map((e) => ({
    locationId: e.locationId,
    locationName: e.locationName,
    checkCount: e.total,
    uptimePercent: e.total ? Number(((e.successful / e.total) * 100).toFixed(2)) : null,
  }));

  return res.json({
    range: req.query.range,
    byDevice: deviceRows.sort((a, b) => (a.uptimePercent ?? -1) - (b.uptimePercent ?? -1)),
    byLocation: locationRows.sort((a, b) => (a.uptimePercent ?? -1) - (b.uptimePercent ?? -1)),
  });
}

module.exports = { getDeviceStats, mttrReport, uptimeReport };
