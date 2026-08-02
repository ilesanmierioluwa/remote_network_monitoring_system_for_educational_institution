const bcrypt = require('bcrypt');
const { ObjectId } = require('mongodb');

const TEST_PORT = 4107;
process.env.PORT = String(TEST_PORT);

const { connectWithRetry, disconnectDB, getCollection } = require('../src/config/db');
const { startServer } = require('../src/server');
const { assertEnv } = require('../src/config/env');

const BASE = `http://localhost:${TEST_PORT}`;

async function main() {
  assertEnv();
  await connectWithRetry();

  const users = getCollection('users');
  await users.deleteOne({ email: 'api.test@campuswatch.local' });
  await users.insertOne({
    name: 'API Test Admin',
    email: 'api.test@campuswatch.local',
    passwordHash: await bcrypt.hash('testpass123', 10),
    role: 'admin',
    assignedLocationIds: [],
    isActive: true,
    createdAt: new Date(),
  });

  const server = await startServer();

  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'api.test@campuswatch.local', password: 'testpass123' }),
  });
  const loginJson = await loginRes.json();
  console.log(`login status=${loginRes.status} token=${loginJson.token ? 'yes' : 'no'}`);
  const token = loginJson.token;
  const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  let res, json;

  res = await fetch(`${BASE}/api/locations`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ name: 'API Test Building', buildingBlock: 'Block A' }) });
  json = await res.json();
  console.log(`create location status=${res.status} name=${json.name || json.error}`);
  const locationId = json._id;

  res = await fetch(`${BASE}/api/locations`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ name: 'API Test Building', buildingBlock: 'Block A' }) });
  console.log(`duplicate location status=${res.status} (expect 409)`);

  res = await fetch(`${BASE}/api/devices`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'API Test Gateway',
      type: 'router',
      ipAddress: '192.168.42.40',
      locationId,
      icmpEnabled: true,
      checkIntervalSeconds: 60,
      consecutiveFailuresForIncident: 3,
      consecutiveSuccessesForResolve: 2,
    }),
  });
  json = await res.json();
  console.log(`create device status=${res.status} name=${json.name || json.error}`);
  const deviceId = json._id;

  res = await fetch(`${BASE}/api/devices`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ name: 'API Test Dup', type: 'switch', ipAddress: '192.168.42.40' }),
  });
  json = await res.json();
  console.log(`duplicate IP status=${res.status} (expect 409) error=${json.error ? json.error.slice(0, 70) : '-'}`);

  res = await fetch(`${BASE}/api/devices?locationId=${locationId}`, { headers: authHeaders });
  json = await res.json();
  console.log(`list devices filtered by location: count=${json.length}`);

  const csv = [
    'name,type,ipAddress,location,icmpEnabled,tcpPort,checkIntervalSeconds',
    'CSV Valid Router,router,192.168.42.119,API Test Building,true,,30',
    'CSV Broken Device,switch,999.999.1.1,API Test Building,true,,30',
  ].join('\n');
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'devices.csv');
  res = await fetch(`${BASE}/api/devices/bulk-import`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  json = await res.json();
  console.log(`bulk import status=${res.status} imported=${json.imported} failed=${json.failed}`);
  if (json.errors && json.errors.length) console.log(`   first error: ${json.errors[0].reason}`);

  res = await fetch(`${BASE}/api/devices/${deviceId}`, { method: 'PATCH', headers: authHeaders, body: JSON.stringify({ name: 'API Test Gateway Renamed', checkIntervalSeconds: 120 }) });
  json = await res.json();
  console.log(`patch device status=${res.status} newName=${json.name || json.error}`);

  res = await fetch(`${BASE}/api/devices/${deviceId}/maintenance-windows`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ startAt: new Date(Date.now() - 60000).toISOString(), endAt: new Date(Date.now() + 3600000).toISOString(), reason: 'Test window' }),
  });
  json = await res.json();
  console.log(`create maintenance window status=${res.status} reason=${json.reason || json.error}`);

  res = await fetch(`${BASE}/api/devices/${deviceId}`, { method: 'DELETE', headers: authHeaders });
  json = await res.json();
  console.log(`delete device status=${res.status} success=${json.success || json.error}`);

  await getCollection('devices').deleteMany({ ipAddress: { $in: ['192.168.42.40', '192.168.42.119'] } });
  await getCollection('locations').deleteMany({ name: 'API Test Building' });
  await users.deleteOne({ email: 'api.test@campuswatch.local' });

  schedulerStop();
  await disconnectDB();
  server.close();
  console.log('\nPhase 7 API test complete.');
  process.exit(0);
}

function schedulerStop() {
  const scheduler = require('../src/services/schedulerService');
  scheduler.stopScheduler();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
