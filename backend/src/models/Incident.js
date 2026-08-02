const { getCollection } = require('../config/db');

const COLLECTION = 'incidents';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ deviceId: 1, status: 1 });
  await col.createIndex({ status: 1, detectedAt: -1 });
}

module.exports = { COLLECTION, createIndexes };
