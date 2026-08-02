const { getCollection } = require('../config/db');

const COLLECTION = 'auditLogs';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ actorUserId: 1, timestamp: -1 });
  await col.createIndex({ targetType: 1, targetId: 1 });
}

module.exports = { COLLECTION, createIndexes };
