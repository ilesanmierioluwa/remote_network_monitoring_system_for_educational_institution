const multer = require('multer');
const { parse } = require('csv-parse');
const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');
const scheduler = require('../services/schedulerService');
const { logAction } = require('../services/auditService');
const incidentService = require('../services/incidentService');

const DEVICE_TYPES = ['router', 'switch', 'access_point', 'server', 'other'];
const IP_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function isObjectId(value) {
  return ObjectId.isValid(value) && String(new ObjectId(value)) === String(value);
}

function validIp(ip) {
  return IP_REGEX.test(ip) && ip.split('.').every((octet) => Number(octet) <= 255);
}

function parseBool(value) {
  if (value === undefined || value === null || value === '') return undefined;
  return ['true', '1', 'yes', 'on'].includes(String(value).toLowerCase());
}

async function checkIpConflict(ipAddress, excludeDeviceId = null) {
  const devices = getCollection('devices');
  const filter = { ipAddress, isActive: true };
  if (excludeDeviceId) {
    filter._id = { $ne: new ObjectId(excludeDeviceId) };
  }
  const existing = await devices.findOne(filter);
  if (existing) {
    const err = new Error(
      `IP address conflict: ${ipAddress} is already assigned to active device "${existing.name}"`
    );
    err.status = 409;
    err.existingDevice = existing;
    throw err;
  }
}

async function resolveLocation(locationRef) {
  const locations = getCollection('locations');
  if (!locationRef) return null;
  const value = String(locationRef).trim();
  if (isObjectId(value)) {
    return locations.findOne({ _id: new ObjectId(value) });
  }
  return locations.findOne({ name: value });
}

function buildDeviceDoc(input) {
  return {
    name: String(input.name).trim(),
    type: input.type,
    ipAddress: input.ipAddress,
    macAddress: input.macAddress || null,
    locationId: input.locationId || null,
    parentDeviceId: input.parentDeviceId || null,
    checkMethods: input.checkMethods || { icmpEnabled: true, tcpPort: null },
    checkIntervalSeconds: input.checkIntervalSeconds || 60,
    responseTimeThresholdMs: input.responseTimeThresholdMs || 500,
    consecutiveFailuresForIncident: input.consecutiveFailuresForIncident || 3,
    consecutiveSuccessesForResolve: input.consecutiveSuccessesForResolve || 2,
    isActive: input.isActive !== undefined ? input.isActive : true,
    lastCheckedAt: null,
    currentStatus: 'unknown',
    consecutiveFailureCount: 0,
    consecutiveSuccessCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function validateDeviceInput(body) {
  const errors = [];
  if (!body.name || !String(body.name).trim()) errors.push('name is required');
  if (!body.ipAddress) errors.push('ipAddress is required');
  else if (!validIp(body.ipAddress)) errors.push(`invalid IP address: ${body.ipAddress}`);
  if (body.type && !DEVICE_TYPES.includes(body.type)) errors.push(`type must be one of: ${DEVICE_TYPES.join(', ')}`);
  if (body.checkIntervalSeconds && (Number(body.checkIntervalSeconds) < 5 || Number(body.checkIntervalSeconds) > 86400)) {
    errors.push('checkIntervalSeconds must be between 5 and 86400');
  }
  if (body.parentDeviceId && !isObjectId(body.parentDeviceId)) errors.push('invalid parentDeviceId');
  return errors;
}

async function listDevices(req, res) {
  const { locationId, type, status, includeInactive } = req.query;
  const filter = {};
  if (locationId && isObjectId(locationId)) filter.locationId = new ObjectId(locationId);
  if (type) filter.type = type;
  if (status) filter.currentStatus = status;
  if (includeInactive !== 'true') filter.isActive = true;

  const devices = await getCollection('devices').find(filter).sort({ name: 1 }).toArray();
  const locations = await getCollection('locations').find({}).toArray();
  const locationMap = new Map(locations.map((l) => [l._id.toString(), l]));

  const result = devices.map((d) => {
    const location = d.locationId ? locationMap.get(d.locationId.toString()) : null;
    return {
      ...d,
      locationName: location ? location.name : null,
      locationBuildingBlock: location ? location.buildingBlock : null,
    };
  });

  return res.json(result);
}

async function createDevice(req, res) {
  const body = req.body || {};
  const errors = validateDeviceInput(body);
  if (errors.length) {
    return res.status(400).json({ error: errors.join('; ') });
  }

  const location = body.locationId ? await resolveLocation(body.locationId) : null;
  if (body.locationId && !location) {
    return res.status(400).json({ error: 'locationId does not match any location' });
  }

  const parentDeviceId = body.parentDeviceId ? new ObjectId(body.parentDeviceId) : null;
  if (parentDeviceId) {
    const parent = await getCollection('devices').findOne({ _id: parentDeviceId });
    if (!parent) {
      return res.status(400).json({ error: 'parentDeviceId does not match any device' });
    }
  }

  try {
    await checkIpConflict(body.ipAddress);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }

  const doc = buildDeviceDoc({
    ...body,
    type: body.type || 'other',
    locationId: location ? location._id : null,
    parentDeviceId,
    checkMethods: {
      icmpEnabled: parseBool(body.icmpEnabled) !== undefined ? parseBool(body.icmpEnabled) : true,
      tcpPort: body.tcpPort ? Number(body.tcpPort) : null,
    },
  });

  try {
    const result = await getCollection('devices').insertOne(doc);
    const device = await getCollection('devices').findOne({ _id: result.insertedId });
    await scheduler.rescheduleDevice(device._id);

    await logAction({
      actorUserId: req.user._id,
      action: 'device.create',
      targetType: 'device',
      targetId: device._id,
      details: { name: device.name, ipAddress: device.ipAddress },
    });

    return res.status(201).json(device);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: `IP address already in use: ${body.ipAddress}` });
    }
    throw err;
  }
}

async function bulkImportDevices(req, res) {
  const csvString = req.file ? req.file.buffer.toString('utf-8') : null;
  if (!csvString) {
    return res.status(400).json({ error: 'CSV file is required' });
  }

  const rows = await new Promise((resolve, reject) => {
    parse(csvString, { columns: true, skip_empty_lines: true, trim: true }, (err, records) => {
      if (err) return reject(err);
      resolve(records || []);
    });
  });

  const imported = [];
  const errors = [];
  const seenIpsInBatch = new Set();

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const rowLabel = `row ${index + 2}`;
    const rowErrors = [];

    if (!row.name || !row.name.trim()) rowErrors.push('name is required');
    if (!row.ipAddress || !validIp(row.ipAddress)) rowErrors.push('invalid/missing IP address');

    let location = null;
    if (row.location) {
      location = await resolveLocation(row.location);
      if (!location) rowErrors.push(`unknown location: ${row.location}`);
    }

    if (seenIpsInBatch.has(row.ipAddress)) rowErrors.push('duplicate IP within this batch');
    else if (row.ipAddress) {
      seenIpsInBatch.add(row.ipAddress);
      try {
        await checkIpConflict(row.ipAddress);
      } catch (err) {
        rowErrors.push(err.message);
      }
    }

    if (rowErrors.length) {
      errors.push({ row: rowLabel, reason: rowErrors.join('; '), data: row });
      continue;
    }

    let parentDeviceId = null;
    if (row.parentDeviceId) {
      if (!isObjectId(row.parentDeviceId)) {
        errors.push({ row: rowLabel, reason: 'invalid parentDeviceId', data: row });
        continue;
      }
      parentDeviceId = new ObjectId(row.parentDeviceId);
    }

    const doc = buildDeviceDoc({
      name: row.name,
      type: row.type && DEVICE_TYPES.includes(row.type) ? row.type : 'other',
      ipAddress: row.ipAddress,
      macAddress: row.macAddress || null,
      locationId: location ? location._id : null,
      parentDeviceId,
      checkMethods: {
        icmpEnabled: row.icmpEnabled === undefined ? true : parseBool(row.icmpEnabled) === true,
        tcpPort: row.tcpPort ? Number(row.tcpPort) : null,
      },
      checkIntervalSeconds: row.checkIntervalSeconds ? Number(row.checkIntervalSeconds) : 60,
      responseTimeThresholdMs: row.responseTimeThresholdMs ? Number(row.responseTimeThresholdMs) : 500,
      consecutiveFailuresForIncident: row.consecutiveFailuresForIncident ? Number(row.consecutiveFailuresForIncident) : 3,
      consecutiveSuccessesForResolve: row.consecutiveSuccessesForResolve ? Number(row.consecutiveSuccessesForResolve) : 2,
    });

    try {
      const result = await getCollection('devices').insertOne(doc);
      imported.push(result.insertedId);
      await scheduler.rescheduleDevice(result.insertedId);
    } catch (err) {
      errors.push({ row: rowLabel, reason: err.code === 11000 ? `IP already in use: ${row.ipAddress}` : err.message, data: row });
    }
  }

  await logAction({
    actorUserId: req.user._id,
    action: 'device.bulkImport',
    targetType: 'device',
    targetId: null,
    details: { importedCount: imported.length, failedCount: errors.length },
  });

  return res.status(201).json({ imported: imported.length, failed: errors.length, errors, importedIds: imported });
}

async function patchDevice(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const devices = getCollection('devices');
  const device = await devices.findOne({ _id: new ObjectId(id) });
  if (!device) return res.status(404).json({ error: 'Device not found' });

  const body = req.body || {};

  if (body.ipAddress !== undefined) {
    if (!validIp(body.ipAddress)) return res.status(400).json({ error: `invalid IP address: ${body.ipAddress}` });
    try {
      await checkIpConflict(body.ipAddress, id);
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  }

  if (body.locationId !== undefined && body.locationId !== null && body.locationId !== '') {
    const location = await resolveLocation(body.locationId);
    if (!location) return res.status(400).json({ error: 'locationId does not match any location' });
    body.locationId = location._id;
  } else if (body.locationId === null || body.locationId === '') {
    body.locationId = null;
  }

  if (body.parentDeviceId !== undefined) {
    if (body.parentDeviceId === null || body.parentDeviceId === '') {
      body.parentDeviceId = null;
    } else {
      if (!isObjectId(body.parentDeviceId)) return res.status(400).json({ error: 'invalid parentDeviceId' });
      const parent = await devices.findOne({ _id: new ObjectId(body.parentDeviceId) });
      if (!parent) return res.status(400).json({ error: 'parentDeviceId does not match any device' });
      if (String(body.parentDeviceId) === id) return res.status(400).json({ error: 'device cannot be its own parent' });
      body.parentDeviceId = new ObjectId(body.parentDeviceId);
    }
  }

  if (body.type !== undefined && !DEVICE_TYPES.includes(body.type)) {
    return res.status(400).json({ error: `type must be one of: ${DEVICE_TYPES.join(', ')}` });
  }

  const allowedFields = [
    'name', 'type', 'ipAddress', 'macAddress', 'locationId', 'parentDeviceId',
    'checkIntervalSeconds', 'responseTimeThresholdMs', 'consecutiveFailuresForIncident',
    'consecutiveSuccessesForResolve', 'isActive',
  ];
  const update = {};
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      update[field] = body[field];
    }
  }

  if (body.icmpEnabled !== undefined || body.tcpPort !== undefined) {
    update.checkMethods = {
      icmpEnabled: body.icmpEnabled !== undefined ? parseBool(body.icmpEnabled) === true : device.checkMethods.icmpEnabled,
      tcpPort: body.tcpPort !== undefined ? (body.tcpPort ? Number(body.tcpPort) : null) : device.checkMethods.tcpPort,
    };
  }

  update.updatedAt = new Date();

  await devices.updateOne({ _id: device._id }, { $set: update });
  const updated = await devices.findOne({ _id: device._id });

  await scheduler.rescheduleDevice(updated._id);

  await logAction({
    actorUserId: req.user._id,
    action: 'device.update',
    targetType: 'device',
    targetId: updated._id,
    details: { changedFields: Object.keys(update).filter((f) => f !== 'updatedAt') },
  });

  return res.json(updated);
}

async function deleteDevice(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const devices = getCollection('devices');
  const device = await devices.findOne({ _id: new ObjectId(id) });
  if (!device) return res.status(404).json({ error: 'Device not found' });

  const openIncident = await getCollection('incidents').findOne({
    deviceId: device._id,
    status: { $ne: 'resolved' },
  });
  if (openIncident) {
    return res.status(409).json({
      error: 'Cannot delete device with an open incident. Resolve or acknowledge the incident first.',
    });
  }

  const referencedAsParent = await devices.findOne({ parentDeviceId: device._id, isActive: true });
  if (referencedAsParent) {
    return res.status(409).json({
      error: `Cannot delete device referenced as parent by "${referencedAsParent.name}". Reassign or delete the child device first.`,
    });
  }

  await devices.deleteOne({ _id: device._id });
  scheduler.stopTimer(device._id);

  await logAction({
    actorUserId: req.user._id,
    action: 'device.delete',
    targetType: 'device',
    targetId: device._id,
    details: { name: device.name, ipAddress: device.ipAddress },
  });

  return res.json({ success: true });
}

async function listChecks(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const { range = '24h' } = req.query;
  const rangeMs = parseRange(range);
  const filter = { deviceId: new ObjectId(id) };
  if (rangeMs) filter.checkedAt = { $gte: new Date(Date.now() - rangeMs) };

  const checks = await getCollection('checkResults')
    .find(filter)
    .sort({ checkedAt: -1 })
    .limit(2000)
    .toArray();

  return res.json(checks);
}

function parseRange(range) {
  const match = String(range).match(/^(\d+)([mhd])$/);
  if (!match) return null;
  const [, num, unit] = match;
  const multipliers = { m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 };
  return Number(num) * multipliers[unit];
}

async function createMaintenanceWindowForDevice(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const device = await getCollection('devices').findOne({ _id: new ObjectId(id) });
  if (!device) return res.status(404).json({ error: 'Device not found' });

  const { startAt, endAt, reason } = req.body || {};
  if (!startAt || !endAt) {
    return res.status(400).json({ error: 'startAt and endAt are required' });
  }

  try {
    const window = await incidentService.createMaintenanceWindow({
      deviceId: id,
      startAt,
      endAt,
      reason,
      createdByUserId: req.user._id,
    });

    await logAction({
      actorUserId: req.user._id,
      action: 'maintenanceWindow.create',
      targetType: 'maintenanceWindow',
      targetId: window._id,
      details: { deviceId: id, startAt, endAt, reason },
    });

    return res.status(201).json(window);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }
}

async function listMaintenanceWindowsForDevice(req, res) {
  const { id } = req.params;
  if (!isObjectId(id)) return res.status(400).json({ error: 'Invalid device id' });

  const windows = await getCollection('maintenanceWindows')
    .find({ deviceId: new ObjectId(id) })
    .sort({ startAt: -1 })
    .toArray();

  return res.json(windows);
}

module.exports = {
  upload,
  listDevices,
  createDevice,
  bulkImportDevices,
  patchDevice,
  deleteDevice,
  listChecks,
  createMaintenanceWindowForDevice,
  listMaintenanceWindowsForDevice,
};
