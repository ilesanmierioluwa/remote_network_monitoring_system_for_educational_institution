const { getCollection } = require('../config/db');

const COLLECTION = 'maintenanceWindows';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ deviceId: 1, startAt: -1, endAt: -1 });
}

module.exports = { COLLECTION, createIndexes };
