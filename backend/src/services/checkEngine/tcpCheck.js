const net = require('node:net');

function tcpCheck(ipAddress, port, options = {}) {
  const { timeoutMs = 3000 } = options;

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const startTime = Date.now();

    const finish = (result) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(result);
      }
    };

    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      const responseTimeMs = Date.now() - startTime;
      finish({
        success: true,
        responseTimeMs,
        methodUsed: 'tcp',
        errorMessage: null,
      });
    });

    socket.once('timeout', () => {
      finish({
        success: false,
        responseTimeMs: null,
        methodUsed: 'tcp',
        errorMessage: `TCP connect to ${ipAddress}:${port} timed out after ${timeoutMs}ms`,
      });
    });

    socket.once('error', (err) => {
      finish({
        success: false,
        responseTimeMs: null,
        methodUsed: 'tcp',
        errorMessage: `TCP connect to ${ipAddress}:${port} failed: ${err.code || err.message}`,
      });
    });

    socket.connect(port, ipAddress);
  });
}

module.exports = { tcpCheck };
