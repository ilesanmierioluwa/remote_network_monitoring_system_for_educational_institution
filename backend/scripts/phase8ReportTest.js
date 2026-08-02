const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const { getDeviceStats, mttrReport, uptimeReport } = require('../src/controllers/reportController');

function call(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      json: (body) => resolve({ status: 200, body }),
      status: (code) => ({ json: (body) => resolve({ status: code, body }) }),
    };
    handler(req, res).catch(reject);
  });
}

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const devices = getCollection('devices');
  const checks = getCollection('checkResults');
  const incidents = getCollection('incidents');
  const locations = getCollection('locations');

  const locA = await locations.insertOne({ name: 'Faculty of Science', buildingBlock: 'Block B', createdAt: new Date() });
  const locB = await locations.insertOne({ name: 'Bursary', buildingBlock: 'Block C', createdAt: new Date() });

  const d1 = await devices.insertOne({ name: 'Report Router A', type: 'router', ipAddress: '10.99.100.1', locationId: locA.insertedId, parentDeviceId: null, checkMethods: { icmpEnabled: true, tcpPort: null }, checkIntervalSeconds: 60, responseTimeThresholdMs: 500, consecutiveFailuresForIncident: 3, consecutiveSuccessesForResolve: 2, isActive: true, currentStatus: 'up', consecutiveFailureCount: 0, consecutiveSuccessCount: 0, createdAt: new Date(), updatedAt: new Date() });
  const d2 = await devices.insertOne({ name: 'Report Switch B', type: 'switch', ipAddress: '10.99.100.2', locationId: locB.insertedId, parentDeviceId: null, checkMethods: { icmpEnabled: true, tcpPort: null }, checkIntervalSeconds: 60, responseTimeThresholdMs: 500, consecutiveFailuresForIncident: 3, consecutiveSuccessesForResolve: 2, isActive: true, currentStatus: 'up', consecutiveFailureCount: 0, consecutiveSuccessCount: 0, createdAt: new Date(), updatedAt: new Date() });

  const now = Date.now();
  // D1: 80 success + 20 failure = 80% uptime
  for (let i = 0; i < 80; i += 1) {
    await checks.insertOne({ deviceId: d1.insertedId, checkedAt: new Date(now - i * 60000), methodUsed: 'icmp', success: true, responseTimeMs: 10, errorMessage: null });
  }
  for (let i = 0; i < 20; i += 1) {
    await checks.insertOne({ deviceId: d1.insertedId, checkedAt: new Date(now - i * 60000), methodUsed: 'icmp', success: false, responseTimeMs: null, errorMessage: 'no reply' });
  }
  // D2: 10 success = 100% uptime
  for (let i = 0; i < 10; i += 1) {
    await checks.insertOne({ deviceId: d2.insertedId, checkedAt: new Date(now - i * 60000), methodUsed: 'icmp', success: true, responseTimeMs: 20, errorMessage: null });
  }

  // D1 incidents: downtime 100, 200, 300 -> MTTR 200s. D2: 50s.
  for (const [deviceId, dts] of [[d1.insertedId, [100, 200, 300]], [d2.insertedId, [50]]]) {
    for (const dt of dts) {
      const detectedAt = new Date(now - 60 * 60 * 1000);
      await incidents.insertOne({
        deviceId,
        status: 'resolved',
        severity: 'major',
        isRootCause: false,
        correlatedChildIncidentIds: [],
        parentIncidentId: null,
        detectedAt,
        acknowledgedAt: null,
        acknowledgedByUserId: null,
        resolvedAt: new Date(detectedAt.getTime() + dt * 1000),
        downtimeDurationSeconds: dt,
        timeline: [],
      });
    }
  }

  const statsD1 = await call(getDeviceStats, { params: { id: d1.insertedId.toString() }, query: { range: '7d' } });
  console.log('=== Device stats (expect uptime 80.00, mttr 200) ===');
  console.log(`D1 uptimePercent=${statsD1.body.uptimePercent} mttrSeconds=${statsD1.body.mttrSeconds} checks=${statsD1.body.checkCount} incidents=${statsD1.body.incidentCount}`);

  const uptime = await call(uptimeReport, { params: {}, query: { range: '7d' } });
  const d1Row = uptime.body.byDevice.find((r) => String(r.deviceId) === String(d1.insertedId));
  const d2Row = uptime.body.byDevice.find((r) => String(r.deviceId) === String(d2.insertedId));
  console.log('\n=== Uptime report (expect D1=80.00, D2=100.00) ===');
  console.log(`D1=${d1Row.uptimePercent} D2=${d2Row.uptimePercent}`);

  const mttr = await call(mttrReport, { params: {}, query: { range: '7d' } });
  const m1 = mttr.body.byDevice.find((r) => String(r.deviceId) === String(d1.insertedId));
  const m2 = mttr.body.byDevice.find((r) => String(r.deviceId) === String(d2.insertedId));
  console.log('\n=== MTTR report (expect D1=200, D2=50) ===');
  console.log(`D1=${m1.mttrSeconds} D2=${m2.mttrSeconds}`);

  await checks.deleteMany({ deviceId: { $in: [d1.insertedId, d2.insertedId] } });
  await incidents.deleteMany({ deviceId: { $in: [d1.insertedId, d2.insertedId] } });
  await devices.deleteMany({ _id: { $in: [d1.insertedId, d2.insertedId] } });
  await locations.deleteMany({ _id: { $in: [locA.insertedId, locB.insertedId] } });

  console.log('\nPhase 8 test complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
