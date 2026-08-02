const { getCollection } = require('../config/db');

const COLLECTION = 'checkResults';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ deviceId: 1, checkedAt: -1 });
}

module.exports = { COLLECTION, createIndexes };
