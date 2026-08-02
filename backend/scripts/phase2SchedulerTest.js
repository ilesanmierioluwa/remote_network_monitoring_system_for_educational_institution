const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const scheduler = require('../src/services/schedulerService');

const RUN_SECONDS = 14;

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const devices = getCollection('devices');
  const checkResults = getCollection('checkResults');

  const seeds = [
    { name: 'Phase2-Gateway', ipAddress: '192.168.42.40', checkMethods: { icmpEnabled: true, tcpPort: null }, checkIntervalSeconds: 5 },
    { name: 'Phase2-CloudflareDNS', ipAddress: '1.1.1.1', checkMethods: { icmpEnabled: true, tcpPort: null }, checkIntervalSeconds: 6 },
    { name: 'Phase2-DownDevice', ipAddress: '203.0.113.9', checkMethods: { icmpEnabled: true, tcpPort: null }, checkIntervalSeconds: 7 },
  ];

  const seededIds = [];
  for (const seed of seeds) {
    const existing = await devices.findOne({ ipAddress: seed.ipAddress });
    if (existing) {
      await devices.deleteOne({ _id: existing._id });
      await checkResults.deleteMany({ deviceId: existing._id });
    }
    const res = await devices.insertOne({
      ...seed,
      type: 'router',
      macAddress: null,
      locationId: null,
      parentDeviceId: null,
      responseTimeThresholdMs: 500,
      consecutiveFailuresForIncident: 3,
      consecutiveSuccessesForResolve: 2,
      isActive: true,
      lastCheckedAt: null,
      currentStatus: 'unknown',
      consecutiveFailureCount: 0,
      consecutiveSuccessCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    seededIds.push(res.insertedId);
  }

  console.log(`Seeded ${seededIds.length} devices. Starting scheduler for ${RUN_SECONDS}s...`);
  await scheduler.startScheduler();

  await new Promise((resolve) => setTimeout(resolve, RUN_SECONDS * 1000));

  scheduler.stopScheduler();

  console.log('\n=== checkResults recorded ===\n');
  for (const id of seededIds) {
    const docs = await checkResults.find({ deviceId: id }).sort({ checkedAt: 1 }).toArray();
    const device = await devices.findOne({ _id: id });
    console.log(`\n${device.name} (${device.ipAddress}) -> lastCheckedAt=${device.lastCheckedAt ? 'yes' : 'no'} results=${docs.length}`);
    for (const d of docs) {
      console.log(`   ${d.checkedAt.toISOString()} method=${d.methodUsed} success=${d.success} ms=${d.responseTimeMs}`);
    }
  }

  for (const id of seededIds) {
    await devices.deleteOne({ _id: id });
    await checkResults.deleteMany({ deviceId: id });
  }
  console.log('\nCleanup done.');

  await disconnectDB();
  console.log('Phase 2 test complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
