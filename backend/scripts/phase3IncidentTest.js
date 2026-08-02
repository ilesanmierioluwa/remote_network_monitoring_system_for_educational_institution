const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const incidentService = require('../src/services/incidentService');

async function seedDevice(overrides = {}) {
  const devices = getCollection('devices');
  const doc = {
    name: overrides.name || 'Test Device',
    type: overrides.type || 'router',
    ipAddress: overrides.ipAddress || '10.99.99.1',
    macAddress: null,
    locationId: null,
    parentDeviceId: null,
    checkMethods: { icmpEnabled: true, tcpPort: null },
    checkIntervalSeconds: 60,
    responseTimeThresholdMs: 500,
    consecutiveFailuresForIncident: overrides.failures || 3,
    consecutiveSuccessesForResolve: overrides.successes || 2,
    isActive: true,
    lastCheckedAt: null,
    currentStatus: 'unknown',
    consecutiveFailureCount: 0,
    consecutiveSuccessCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
  const res = await devices.insertOne(doc);
  return res.insertedId;
}

async function loadDevice(id) {
  return getCollection('devices').findOne({ _id: id });
}

function okResult() {
  return { success: true, responseTimeMs: 10, methodUsed: 'icmp', errorMessage: null };
}

function failResult() {
  return { success: false, responseTimeMs: null, methodUsed: 'icmp', errorMessage: 'no reply' };
}

async function run(deviceId, results) {
  for (const r of results) {
    const device = await loadDevice(deviceId);
    await incidentService.processCheckResult(device, r);
  }
  return loadDevice(deviceId);
}

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const incidents = getCollection('incidents');
  const devices = getCollection('devices');

  console.log('\n=== Scenario 1: normal open + auto-resolve ===\n');
  let id = await seedDevice({ name: 'S1-Router', ipAddress: '10.99.99.1', failures: 3, successes: 2 });

  let dev = await run(id, [failResult(), failResult()]);
  console.log(`after 2 failures: status=${dev.currentStatus} failCount=${dev.consecutiveFailureCount} openIncidents=${await incidents.countDocuments({ deviceId: id, status: { $ne: 'resolved' } })}`);

  dev = await run(id, [failResult()]);
  console.log(`after 3 failures: status=${dev.currentStatus} openIncidents=${await incidents.countDocuments({ deviceId: id, status: { $ne: 'resolved' } })}`);

  dev = await run(id, [failResult()]);
  console.log(`after 4th failure (dup-open prevention): openIncidents=${await incidents.countDocuments({ deviceId: id, status: { $ne: 'resolved' } })}`);

  dev = await run(id, [okResult()]);
  console.log(`after 1 success: status=${dev.currentStatus} successCount=${dev.consecutiveSuccessCount}`);

  dev = await run(id, [okResult()]);
  const resolved = await incidents.findOne({ deviceId: id, status: 'resolved' });
  console.log(`after 2 successes: status=${dev.currentStatus} resolved=${resolved ? 'yes' : 'no'} downtime=${resolved ? resolved.downtimeDurationSeconds + 's' : '-'}`);

  await devices.deleteOne({ _id: id });
  await incidents.deleteMany({ deviceId: id });
  await getCollection('checkResults').deleteMany({ deviceId: id });

  console.log('\n=== Scenario 2: degraded (slow but reachable) ===\n');
  id = await seedDevice({ name: 'S2-SlowDevice', ipAddress: '10.99.99.2', failures: 3, successes: 2, responseTimeThresholdMs: 100 });
  await run(id, [okResult()]);
  dev = await run(id, [{ success: true, responseTimeMs: 700, methodUsed: 'icmp', errorMessage: null }]);
  console.log(`slow response: status=${dev.currentStatus} (expect degraded)`);
  await devices.deleteOne({ _id: id });
  await incidents.deleteMany({ deviceId: id });

  console.log('\n=== Scenario 3: flapping detection ===\n');
  id = await seedDevice({ name: 'S3-FlappingAP', ipAddress: '10.99.99.3', type: 'access_point', failures: 1, successes: 1 });
  // cycle open->resolve->open->resolve->open
  const flappingHistory = [];
  for (let i = 0; i < 3; i += 1) {
    await run(id, [failResult()]); // opens incident
    const devAfterOpen = await loadDevice(id);
    flappingHistory.push(`cycle${i + 1}:status=${devAfterOpen.currentStatus}`);
    await run(id, [okResult()]); // resolves
    const devAfterResolve = await loadDevice(id);
    flappingHistory.push(`resolved status=${devAfterResolve.currentStatus}`);
  }
  // Third open should have marked flapping
  dev = await run(id, [failResult()]);
  const flappingIncident = await incidents.findOne({ deviceId: id, status: { $ne: 'resolved' } });
  console.log(flappingHistory.join(' | '));
  console.log(`final status=${dev.currentStatus} (expect flapping), incident note=${flappingIncident ? flappingIncident.timeline[0].note : '-'}`);

  // now stabilize
  for (let i = 0; i < 5; i += 1) {
    await run(id, [okResult()]);
  }
  dev = await loadDevice(id);
  const stabilizedIncident = await incidents.findOne({ deviceId: id, status: 'resolved' });
  console.log(`after stabilization: status=${dev.currentStatus} resolved=${stabilizedIncident ? 'yes' : 'no'}`);

  await devices.deleteOne({ _id: id });
  await incidents.deleteMany({ deviceId: id });
  await getCollection('checkResults').deleteMany({ deviceId: id });

  console.log('\nPhase 3 test complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
