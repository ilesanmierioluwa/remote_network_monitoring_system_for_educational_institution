const { getCollection } = require('../config/db');

const COLLECTION = 'users';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ email: 1 }, { unique: true });
}

module.exports = { COLLECTION, createIndexes };
