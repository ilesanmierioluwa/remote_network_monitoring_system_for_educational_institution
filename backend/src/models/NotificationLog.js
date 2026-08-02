const { getCollection } = require('../config/db');

const COLLECTION = 'notificationLogs';

async function createIndexes() {
  const col = getCollection(COLLECTION);
  await col.createIndex({ incidentId: 1, sentAt: -1 });
}

module.exports = { COLLECTION, createIndexes };
