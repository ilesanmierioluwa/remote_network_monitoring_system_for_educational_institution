const { connectDB, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');
const { pingCheck } = require('../src/services/checkEngine/pingCheck');
const { tcpCheck } = require('../src/services/checkEngine/tcpCheck');
const { runDeviceCheck } = require('../src/services/checkEngine/runCheck');

async function main() {
  assertEnv();
  await connectDB();
  await ensureIndexes();
  console.log('MongoDB connected + indexes ensured.');

  const gateway = '192.168.42.40';
  const self = '192.168.42.119';
  const publicDns = '8.8.8.8';
  const deadLanHost = '192.168.42.250';
  const testNetHost = '203.0.113.1';

  console.log('\n=== Phase 1: Manual check engine test ===\n');

  const scenarios = [
    ['ICMP gateway (real device)', () => pingCheck(gateway)],
    ['ICMP self (localhost)', () => pingCheck(self)],
    ['ICMP public DNS 8.8.8.8', () => pingCheck(publicDns)],
    ['ICMP dead LAN host (should fail)', () => pingCheck(deadLanHost)],
    ['ICMP TEST-NET host (should fail)', () => pingCheck(testNetHost)],
    ['TCP 8.8.8.8:443 (should succeed)', () => tcpCheck(publicDns, 443)],
    ['TCP 1.1.1.1:53 (should succeed)', () => tcpCheck('1.1.1.1', 53)],
    ['TCP TEST-NET :22 (should fail)', () => tcpCheck(testNetHost, 22)],
    ['TCP gateway :80 (likely fail)', () => tcpCheck(gateway, 80)],
  ];

  for (const [label, fn] of scenarios) {
    const r = await fn();
    console.log(
      `[${r.success ? 'OK ' : 'FAIL'}] ${label} -> success=${r.success} responseTimeMs=${r.responseTimeMs}`
    );
    if (!r.success) console.log(`       ${r.errorMessage}`);
  }

  console.log('\n=== runDeviceCheck (multi-method + retry) ===\n');

  const mockDevices = [
    {
      name: 'Mock Gateway',
      ipAddress: gateway,
      checkMethods: { icmpEnabled: true, tcpPort: null },
    },
    {
      name: 'Mock ICMP-off TCP-on',
      ipAddress: publicDns,
      checkMethods: { icmpEnabled: false, tcpPort: 443 },
    },
    {
      name: 'Mock Down Device',
      ipAddress: testNetHost,
      checkMethods: { icmpEnabled: true, tcpPort: null },
    },
  ];

  for (const device of mockDevices) {
    const r = await runDeviceCheck(device);
    console.log(
      `[${r.success ? 'OK ' : 'FAIL'}] ${device.name} -> success=${r.success} methodUsed=${r.methodUsed} retried=${r.retried}`
    );
  }

  console.log('\nDevice indexes ensured:');
  const indexes = await getCollection('devices').indexes();
  console.log(indexes);

  await disconnectDB();
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
