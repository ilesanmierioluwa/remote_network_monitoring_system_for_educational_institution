const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');
const incidentService = require('./incidentService');
const { emit } = require('../sockets/socketHandlers');

function emitResult(device, result) {
  emit('check:result', { deviceId: device._id, result });
}

async function persistCheckResult(device, result) {
  const checkResults = getCollection('checkResults');
  await checkResults.insertOne({
    deviceId: device._id,
    checkedAt: new Date(),
    methodUsed: result.methodUsed,
    success: result.success,
    responseTimeMs: result.responseTimeMs,
    errorMessage: result.errorMessage,
    source: result.source || 'scheduler',
  });
}

async function handleCheckResult(device, result) {
  const previousStatus = device.currentStatus;

  await persistCheckResult(device, result);

  const devices = getCollection('devices');
  await devices.updateOne({ _id: device._id }, { $set: { lastCheckedAt: new Date() } });

  await incidentService.processCheckResult(device, result);

  emitResult(device._id, result);

  const fresh = await devices.findOne({ _id: device._id });
  if (fresh && fresh.currentStatus !== previousStatus) {
    emit('device:statusChanged', {
      deviceId: device._id,
      oldStatus: previousStatus,
      newStatus: fresh.currentStatus,
    });
  }

  return fresh;
}

module.exports = { handleCheckResult, persistCheckResult, emitResult };