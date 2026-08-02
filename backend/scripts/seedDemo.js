const bcrypt = require('bcrypt');
const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const users = getCollection('users');
  const locations = getCollection('locations');
  const devices = getCollection('devices');

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@campuswatch.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'admin123';

  if (!(await users.findOne({ email: adminEmail }))) {
    await users.insertOne({
      name: 'CampusWatch Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 10),
      role: 'admin',
      assignedLocationIds: [],
      isActive: true,
      createdAt: new Date(),
    });
    console.log(`Admin user created: ${adminEmail} / ${adminPassword}`);
  } else {
    console.log('Admin user already exists.');
  }

  const locationSeeds = [
    { name: 'ICT Directorate', buildingBlock: 'ICT Building' },
    { name: 'Faculty of Engineering', buildingBlock: 'Block A' },
    { name: 'Faculty of Science', buildingBlock: 'Block B' },
    { name: 'Bursary', buildingBlock: 'Block C' },
    { name: 'Main Library', buildingBlock: 'Library Complex' },
  ];

  const locationMap = {};
  for (const seed of locationSeeds) {
    let loc = await locations.findOne({ name: seed.name });
    if (!loc) {
      const r = await locations.insertOne({ ...seed, createdAt: new Date() });
      loc = await locations.findOne({ _id: r.insertedId });
      console.log(`Location created: ${seed.name}`);
    }
    locationMap[seed.name] = loc;
  }

  const deviceSeeds = [
    {
      name: 'Core Router 1',
      type: 'router',
      ipAddress: '192.168.42.40',
      locationId: locationMap['ICT Directorate']._id,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 30,
      parentDeviceId: null,
    },
    {
      name: 'ICT Monitoring Server (this machine)',
      type: 'server',
      ipAddress: '192.168.42.119',
      locationId: locationMap['ICT Directorate']._id,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 30,
      parentDeviceId: null,
    },
    {
      name: 'AP Engineering Wing',
      type: 'access_point',
      ipAddress: '192.168.42.100',
      locationId: locationMap['Faculty of Engineering']._id,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 30,
      parentDeviceId: '192.168.42.40',
    },
    {
      name: 'Cloudflare DNS (WAN test)',
      type: 'server',
      ipAddress: '1.1.1.1',
      locationId: null,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 60,
      parentDeviceId: null,
    },
    {
      name: 'Google DNS (WAN test)',
      type: 'server',
      ipAddress: '8.8.8.8',
      locationId: null,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 60,
      parentDeviceId: null,
    },
    {
      name: 'Demo Outage Device (always down)',
      type: 'switch',
      ipAddress: '203.0.113.7',
      locationId: locationMap['Bursary']._id,
      checkMethods: { icmpEnabled: true, tcpPort: null },
      checkIntervalSeconds: 30,
      parentDeviceId: null,
    },
  ];

  for (const seed of deviceSeeds) {
    const existing = await devices.findOne({ ipAddress: seed.ipAddress });
    if (existing) {
      console.log(`Device already exists: ${seed.name} (${seed.ipAddress})`);
      continue;
    }
    let parentDeviceId = null;
    if (seed.parentDeviceId) {
      const parent = await devices.findOne({ ipAddress: seed.parentDeviceId });
      if (parent) parentDeviceId = parent._id;
    }
    await devices.insertOne({
      name: seed.name,
      type: seed.type,
      ipAddress: seed.ipAddress,
      macAddress: null,
      locationId: seed.locationId || null,
      parentDeviceId,
      checkMethods: seed.checkMethods,
      checkIntervalSeconds: seed.checkIntervalSeconds,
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
    console.log(`Device created: ${seed.name} (${seed.ipAddress})`);
  }

  console.log('\nSeed complete.');
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
