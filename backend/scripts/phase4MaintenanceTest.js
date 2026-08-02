const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const incidentService = require('../src/services/incidentService');

async function seedDevice(ip, name) {
  const devices = getCollection('devices');
  const res = await devices.insertOne({
    name,
    type: 'switch',
    ipAddress: ip,
    macAddress: null,
    locationId: null,
    parentDeviceId: null,
    checkMethods: { icmpEnabled: true, tcpPort: null },
    checkIntervalSeconds: 60,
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
  return res.insertedId;
}

async function loadDevice(id) {
  return getCollection('devices').findOne({ _id: id });
}

function failResult() {
  return { success: false, responseTimeMs: null, methodUsed: 'icmp', errorMessage: 'no reply' };
}

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const incidents = getCollection('incidents');
  const windows = getCollection('maintenanceWindows');
  const devices = getCollection('devices');

  const id = await seedDevice('10.99.99.10', 'Phase4-Switch');
  const now = new Date();

  console.log('\n=== Scenario 1: failures during active maintenance window ===\n');
  const window = await incidentService.createMaintenanceWindow({
    deviceId: id,
    startAt: new Date(now.getTime() - 60000),
    endAt: new Date(now.getTime() + 10 * 60 * 1000),
    reason: 'Planned reboot',
    createdByUserId: null,
  });
  console.log('maintenance window created:', window ? 'yes' : 'no');

  let dev = await loadDevice(id);
  for (let i = 0; i < 5; i += 1) {
    await incidentService.processCheckResult(dev, failResult());
    dev = await loadDevice(id);
  }
  console.log(`after 5 failures during window: status=${dev.currentStatus} (expect maintenance)`);
  console.log(`open incidents: ${await incidents.countDocuments({ deviceId: id, status: { $ne: 'resolved' } })} (expect 0)`);
  console.log(`failureCount=${dev.consecutiveFailureCount} (expect 0)`);

  console.log('\n=== Scenario 2: window ends while device still down -> resume detection ===\n');
  await windows.updateOne({ _id: window._id }, { $set: { endAt: new Date() } });
  console.log('window ended (endAt set to now)');

  dev = await loadDevice(id);
  await incidentService.processCheckResult(dev, failResult());
  dev = await loadDevice(id);
  await incidentService.processCheckResult(dev, failResult());
  dev = await loadDevice(id);
  await incidentService.processCheckResult(dev, failResult());
  dev = await loadDevice(id);
  console.log(`after 3 post-window failures: status=${dev.currentStatus} (expect down)`);
  console.log(`open incidents: ${await incidents.countDocuments({ deviceId: id, status: { $ne: 'resolved' } })} (expect 1)`);

  await devices.deleteOne({ _id: id });
  await incidents.deleteMany({ deviceId: id });
  await windows.deleteMany({ deviceId: id });
  await getCollection('checkResults').deleteMany({ deviceId: id });

  console.log('\nPhase 4 test complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
