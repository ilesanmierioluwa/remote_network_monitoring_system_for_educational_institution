const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const incidentService = require('../src/services/incidentService');

async function seedDevice(ip, name, parentId = null) {
  const devices = getCollection('devices');
  const res = await devices.insertOne({
    name,
    type: parentId ? 'access_point' : 'router',
    ipAddress: ip,
    macAddress: null,
    locationId: null,
    parentDeviceId: parentId,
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

async function driveDown(deviceId) {
  let dev = await loadDevice(deviceId);
  for (let i = 0; i < 3; i += 1) {
    await incidentService.processCheckResult(dev, failResult());
    dev = await loadDevice(deviceId);
  }
}

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const incidents = getCollection('incidents');
  const devices = getCollection('devices');

  console.log('\n=== Scenario 1: parent down + children down -> correlated ===\n');
  const parentId = await seedDevice('10.99.99.20', 'Core-Router-1');
  const child1 = await seedDevice('10.99.99.21', 'AP-Library-1', parentId);
  const child2 = await seedDevice('10.99.99.22', 'AP-Library-2', parentId);
  const unrelated = await seedDevice('10.99.99.23', 'Standalone-Server', null);

  await driveDown(parentId);
  await driveDown(child1);
  await driveDown(child2);
  await driveDown(unrelated);

  const parentIncident = await incidents.findOne({ deviceId: parentId, status: { $ne: 'resolved' } });
  const child1Incident = await incidents.findOne({ deviceId: child1, status: { $ne: 'resolved' } });
  const child2Incident = await incidents.findOne({ deviceId: child2, status: { $ne: 'resolved' } });
  const unrelatedIncident = await incidents.findOne({ deviceId: unrelated, status: { $ne: 'resolved' } });

  console.log(`parent isRootCause=${parentIncident.isRootCause} correlatedChildren=${parentIncident.correlatedChildIncidentIds.length} (expect 2)`);
  console.log(`child1 parentIncidentId set=${child1Incident.parentIncidentId ? 'yes' : 'no'} (expect yes)`);
  console.log(`child2 parentIncidentId set=${child2Incident.parentIncidentId ? 'yes' : 'no'} (expect yes)`);
  console.log(`unrelated parentIncidentId set=${unrelatedIncident.parentIncidentId ? 'yes' : 'no'} (expect no)`);

  console.log('\n=== Scenario 2: child down WITHOUT parent down -> no correlation ===\n');
  const child3 = await seedDevice('10.99.99.24', 'AP-Admin-1', parentId);
  // resolve parent incident so it's no longer open
  let parentDev = await loadDevice(parentId);
  for (let i = 0; i < 2; i += 1) {
    await incidentService.processCheckResult(parentDev, { success: true, responseTimeMs: 5, methodUsed: 'icmp', errorMessage: null });
    parentDev = await loadDevice(parentId);
  }
  await driveDown(child3);
  const child3Incident = await incidents.findOne({ deviceId: child3, status: { $ne: 'resolved' } });
  console.log(`child3 parentIncidentId set=${child3Incident.parentIncidentId ? 'yes' : 'no'} (expect no)`);

  await devices.deleteMany({ _id: { $in: [parentId, child1, child2, child3, unrelated] } });
  await incidents.deleteMany({ deviceId: { $in: [parentId, child1, child2, child3, unrelated] } });
  await getCollection('checkResults').deleteMany({ deviceId: { $in: [parentId, child1, child2, child3, unrelated] } });

  console.log('\nPhase 5 test complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
