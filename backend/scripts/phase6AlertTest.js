const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv, env } = require('../src/config/env');
const incidentService = require('../src/services/incidentService');
const alertService = require('../src/services/alertService');

async function seedUser(email) {
  const users = getCollection('users');
  const existing = await users.findOne({ email });
  if (existing) return existing;
  const res = await users.insertOne({
    name: 'Test ICT Staff',
    email,
    passwordHash: 'test',
    role: 'ict_staff',
    assignedLocationIds: [],
    isActive: true,
    createdAt: new Date(),
  });
  return users.findOne({ _id: res.insertedId });
}

async function seedDevice(ip, name, type = 'router') {
  const devices = getCollection('devices');
  const existing = await devices.find({ ipAddress: ip }).toArray();
  const ids = existing.map((d) => d._id);
  if (ids.length) {
    await getCollection('incidents').deleteMany({ deviceId: { $in: ids } });
    await getCollection('notificationLogs').deleteMany({ incidentId: { $in: ids } });
    await getCollection('checkResults').deleteMany({ deviceId: { $in: ids } });
    await devices.deleteMany({ _id: { $in: ids } });
  }
  const res = await devices.insertOne({
    name,
    type,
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

  console.log('Brevo API key present:', alertService.hasApiKey());
  console.log('Sender:', env.brevoSenderEmail);

  const user = await seedUser('ericjay1452@gmail.com');

  incidentService.setAlertHandler((event, payload) => {
    if (event === 'incident:opened') return alertService.handleIncidentOpened(payload);
    if (event === 'incident:correlated') return alertService.handleIncidentCorrelated(payload);
    if (event === 'incident:resolved') return alertService.handleIncidentResolved(payload);
    return null;
  });

  const incidents = getCollection('incidents');
  const devices = getCollection('devices');
  const logs = getCollection('notificationLogs');

  console.log('\n=== Scenario 1: standalone incident open -> email + logged ===\n');
  const devId = await seedDevice('10.99.99.30', 'Bursary-Router');
  let dev = await loadDevice(devId);
  for (let i = 0; i < 3; i += 1) {
    await incidentService.processCheckResult(dev, failResult());
    dev = await loadDevice(devId);
  }
  const inc = await incidents.findOne({ deviceId: devId, status: { $ne: 'resolved' } });
  const logRows = await logs.find({ incidentId: inc._id }).toArray();
  console.log(`incident opened: ${inc._id}`);
  console.log(`notification log rows for incident: ${logRows.length}`);
  for (const l of logRows) {
    console.log(`   status=${l.status} recipient=${l.recipientUserId ? 'yes' : 'no'} err=${l.errorMessage ? l.errorMessage.slice(0, 120) : '-'}`);
  }

  // resolve it to trigger resolve email
  for (let i = 0; i < 2; i += 1) {
    await incidentService.processCheckResult(dev, { success: true, responseTimeMs: 5, methodUsed: 'icmp', errorMessage: null });
    dev = await loadDevice(devId);
  }
  const resolveLogs = await logs.find({ incidentId: inc._id }).toArray();
  console.log(`after resolve, total log rows: ${resolveLogs.length}`);

  await devices.deleteOne({ _id: devId });
  await incidents.deleteMany({ deviceId: devId });
  await logs.deleteMany({ incidentId: inc._id });
  await getCollection('checkResults').deleteMany({ deviceId: devId });

  console.log('\n=== Scenario 2: correlated group -> ONE group alert, children suppressed ===\n');
  const parentId = await seedDevice('10.99.99.40', 'Core-Switch-A');
  const child1 = await seedDevice('10.99.99.41', 'AP-Eng-1', 'access_point');
  const child2 = await seedDevice('10.99.99.42', 'AP-Eng-2', 'access_point');
  await devices.updateOne({ _id: child1 }, { $set: { parentDeviceId: parentId } });
  await devices.updateOne({ _id: child2 }, { $set: { parentDeviceId: parentId } });

  const beforeParent = await incidents.countDocuments({ deviceId: parentId });
  const beforeChild1 = await incidents.countDocuments({ deviceId: child1 });

  // parent down
  let p = await loadDevice(parentId);
  for (let i = 0; i < 3; i += 1) {
    await incidentService.processCheckResult(p, failResult());
    p = await loadDevice(parentId);
  }
  // child1 down -> correlated, should NOT send separate email
  let c = await loadDevice(child1);
  for (let i = 0; i < 3; i += 1) {
    await incidentService.processCheckResult(c, failResult());
    c = await loadDevice(child1);
  }
  // child2 down -> correlated, should NOT send separate email
  c = await loadDevice(child2);
  for (let i = 0; i < 3; i += 1) {
    await incidentService.processCheckResult(c, failResult());
    c = await loadDevice(child2);
  }

  const parentInc = await incidents.findOne({ deviceId: parentId, status: { $ne: 'resolved' } });
  const child1Inc = await incidents.findOne({ deviceId: child1, status: { $ne: 'resolved' } });
  const child2Inc = await incidents.findOne({ deviceId: child2, status: { $ne: 'resolved' } });
  const parentEmailLogs = await logs.countDocuments({ incidentId: parentInc._id, groupAlert: true });
  const child1EmailLogs = await logs.countDocuments({ incidentId: child1Inc._id });
  const child2EmailLogs = await logs.countDocuments({ incidentId: child2Inc._id });

  console.log(`parent correlatedChildren=${parentInc.correlatedChildIncidentIds.length} (expect 2)`);
  console.log(`parent group alert sent (groupAlert log): ${parentEmailLogs} (expect 1)`);
  console.log(`child1 has own email log: ${child1EmailLogs} (expect 0 - suppressed)`);
  console.log(`child2 has own email log: ${child2EmailLogs} (expect 0 - suppressed)`);

  await devices.deleteMany({ _id: { $in: [parentId, child1, child2] } });
  await incidents.deleteMany({ deviceId: { $in: [parentId, child1, child2] } });
  await logs.deleteMany({ incidentId: { $in: [parentInc._id, child1Inc._id, child2Inc._id] } });
  await getCollection('checkResults').deleteMany({ deviceId: { $in: [parentId, child1, child2] } });

  console.log('\nPhase 6 test complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
