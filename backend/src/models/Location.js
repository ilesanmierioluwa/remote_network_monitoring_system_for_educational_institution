const { getCollection } = require('../config/db');

const COLLECTION = 'locations';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ name: 1 }, { unique: true });
}

module.exports = { COLLECTION, createIndexes };
