const { MongoClient } = require('mongodb');
const { env } = require('./env');

const client = new MongoClient(env.mongoUri, {
  serverSelectionTimeoutMS: 10000,
  connectTimeoutMS: 10000,
});

let db = null;

async function connectDB() {
  await client.connect();
  db = client.db('campuswatch');
  await db.command({ ping: 1 });
  return db;
}

function getDB() {
  if (!db) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  return db;
}

function getCollection(name) {
  return getDB().collection(name);
}

async function disconnectDB() {
  await client.close();
}

async function ensureIndexes() {
  const models = [
    require('../models/User'),
    require('../models/Location'),
    require('../models/Device'),
    require('../models/CheckResult'),
    require('../models/Incident'),
    require('../models/MaintenanceWindow'),
    require('../models/NotificationLog'),
    require('../models/AuditLog'),
  ];
  for (const model of models) {
    if (model.createIndexes) {
      await model.createIndexes();
    }
  }
}

async function connectWithRetry(attempts = 5, delayMs = 3000) {
  let lastErr;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await connectDB();
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        console.log(`DB connect attempt ${i}/${attempts} failed, retrying in ${delayMs}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastErr;
}

module.exports = { connectDB, getDB, getCollection, disconnectDB, ensureIndexes, connectWithRetry };
