const { pingCheck } = require('./pingCheck');
const { tcpCheck } = require('./tcpCheck');

const RETRY_DELAY_MS = 1000;

async function attemptDeviceCheck(device) {
  const { ipAddress, checkMethods } = device;
  const methods = [];

  if (checkMethods && checkMethods.icmpEnabled) {
    methods.push({ name: 'icmp', run: () => pingCheck(ipAddress) });
  }
  if (checkMethods && checkMethods.tcpPort) {
    methods.push({ name: 'tcp', run: () => tcpCheck(ipAddress, checkMethods.tcpPort) });
  }

  if (methods.length === 0) {
    return {
      success: false,
      responseTimeMs: null,
      methodUsed: null,
      errorMessage: 'No check method configured for device',
      methodResults: [],
    };
  }

  const methodResults = [];
  for (const method of methods) {
    const result = await method.run();
    methodResults.push({ method: method.name, ...result });
    if (result.success) {
      return { ...result, methodResults };
    }
  }

  const last = methodResults[methodResults.length - 1];
  return {
    success: false,
    responseTimeMs: null,
    methodUsed: last.methodUsed,
    errorMessage: last.errorMessage,
    methodResults,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runDeviceCheck(device) {
  const first = await attemptDeviceCheck(device);
  if (first.success) {
    return { ...first, retried: false };
  }

  await sleep(RETRY_DELAY_MS);
  const second = await attemptDeviceCheck(device);
  return { ...second, retried: true, firstAttempt: first };
}

module.exports = { runDeviceCheck };
