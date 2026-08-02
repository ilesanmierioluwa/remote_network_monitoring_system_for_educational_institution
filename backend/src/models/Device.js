const { getCollection } = require('../config/db');

const COLLECTION = 'devices';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ ipAddress: 1 }, { unique: true, sparse: true });
  await col.createIndex({ locationId: 1 });
  await col.createIndex({ parentDeviceId: 1 });
}

module.exports = { COLLECTION, createIndexes };
