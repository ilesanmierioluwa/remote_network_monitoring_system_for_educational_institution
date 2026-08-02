const ping = require('ping');

async function pingCheck(ipAddress, options = {}) {
  const { timeoutSeconds = 2, deadlineSeconds = 4, packetCount = 2 } = options;
  const res = await ping.promise.probe(ipAddress, {
    timeout: timeoutSeconds,
    deadline: deadlineSeconds,
    min_reply: packetCount,
  });

  if (res.alive) {
    return {
      success: true,
      responseTimeMs: typeof res.time === 'number' ? res.time : null,
      methodUsed: 'icmp',
      errorMessage: null,
    };
  }

  return {
    success: false,
    responseTimeMs: null,
    methodUsed: 'icmp',
    errorMessage: res.output ? res.output.trim().split('\n').slice(-1)[0] : 'ICMP no reply',
  };
}

module.exports = { pingCheck };
