const { ObjectId } = require('mongodb');
const { getCollection } = require('../config/db');

async function logAction({ actorUserId, action, targetType, targetId, details }) {
  const logs = getCollection('auditLogs');
  await logs.insertOne({
    actorUserId: actorUserId ? new ObjectId(actorUserId) : null,
    action,
    targetType: targetType || null,
    targetId: targetId ? new ObjectId(targetId) : null,
    timestamp: new Date(),
    details: details || {},
  });
}

module.exports = { logAction };
