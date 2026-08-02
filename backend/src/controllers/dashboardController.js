const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');

async function getSummary(req, res) {
  const { locationId } = req.query;
  const deviceFilter = {};
  if (locationId && ObjectId.isValid(locationId)) {
    deviceFilter.locationId = new ObjectId(locationId);
  }

  const devices = await getCollection('devices').find(deviceFilter).toArray();
  const active = devices.filter((d) => d.isActive);

  const statusCounts = {};
  for (const d of active) {
    statusCounts[d.currentStatus] = (statusCounts[d.currentStatus] || 0) + 1;
  }

  const withStatus = active.filter((d) => d.currentStatus && d.currentStatus !== 'unknown');
  const healthyCount = withStatus.filter((d) => ['up', 'degraded'].includes(d.currentStatus)).length;
  const overallHealthPercent = withStatus.length
    ? Number(((healthyCount / withStatus.length) * 100).toFixed(2))
    : null;

  const openIncidentFilter = { status: { $ne: 'resolved' } };
  if (locationId && ObjectId.isValid(locationId)) {
    const locDevices = await getCollection('devices').find({ locationId: new ObjectId(locationId) }).toArray();
    openIncidentFilter.deviceId = { $in: locDevices.map((d) => d._id) };
  }
  const openIncidents = await getCollection('incidents').countDocuments(openIncidentFilter);

  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const downByLocation = new Map();
  for (const d of active) {
    if (!['down', 'flapping'].includes(d.currentStatus)) continue;
    const key = d.locationId ? d.locationId.toString() : 'unassigned';
    const entry = downByLocation.get(key) || { locationId: d.locationId, locationName: d.locationId ? (locationMap.get(key) || {}).name : 'Unassigned', downCount: 0, deviceCount: 0 };
    entry.downCount += 1;
    downByLocation.set(key, entry);
  }
  for (const d of active) {
    const key = d.locationId ? d.locationId.toString() : 'unassigned';
    const entry = downByLocation.get(key);
    if (entry) entry.deviceCount += 1;
  }
  const worstLocations = [...downByLocation.values()]
    .sort((a, b) => b.downCount - a.downCount)
    .slice(0, 5);

  const resolvedIncidents = await getCollection('incidents').find({
    status: 'resolved',
    resolvedAt: { $ne: null },
  }).toArray();
  const totalDowntime = resolvedIncidents.reduce((s, i) => s + (i.downtimeDurationSeconds || 0), 0);
  const overallMttrSeconds = resolvedIncidents.length ? Math.round(totalDowntime / resolvedIncidents.length) : null;

  const worstDevices = active
    .filter((d) => d.currentStatus === 'down')
    .map((d) => ({ deviceId: d._id, name: d.name, ipAddress: d.ipAddress, type: d.type, locationName: d.locationId ? (locationMap.get(d.locationId.toString()) || {}).name : null, currentStatus: d.currentStatus }))
    .sort((a, b) => 0)
    .slice(0, 10);

  return res.json({
    deviceCounts: {
      total: devices.length,
      active: active.length,
      byStatus: statusCounts,
    },
    overallHealthPercent,
    openIncidents,
    overallMttrSeconds,
    worstLocations,
    worstDevices,
  });
}

module.exports = { getSummary };
