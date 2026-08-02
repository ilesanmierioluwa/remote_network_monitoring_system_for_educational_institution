'use strict';

const ping = require('ping');
const net = require('net');

const PING_TIMEOUT_SECONDS = 5;
const PING_DEADLINE_SECONDS = 8;
const PING_MIN_REPLY = 90; // treat >= 90% packet loss as unreachable

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function icmpProbe(ipAddress) {
  const res = await ping.promise.probe(ipAddress, {
    timeout: PING_TIMEOUT_SECONDS,
    deadline: PING_DEADLINE_SECONDS,
    min_reply: PING_MIN_REPLY,
  });
  return {
    success: Boolean(res.alive),
    responseTimeMs: typeof res.time === 'number' ? res.time : null,
    packetLossPercent: typeof res.packetLoss === 'number' ? res.packetLoss : null,
  };
}

async function tcpProbe(ipAddress, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const started = Date.now();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ success: ok, responseTimeMs: Date.now() - started });
    };
    socket.setTimeout(3000);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, ipAddress);
  });
}

async function checkDevice(device) {
  const { ipAddress, checkMethods } = device;
  const methods = [];

  if (checkMethods && checkMethods.icmpEnabled) {
    methods.push({ name: 'icmp', run: () => icmpProbe(ipAddress) });
  }
  if (checkMethods && checkMethods.tcpPort) {
    methods.push({ name: 'tcp', run: () => tcpProbe(ipAddress, checkMethods.tcpPort) });
  }

  if (methods.length === 0) {
    return { success: false, methodUsed: null, responseTimeMs: null, errorMessage: 'No check method configured' };
  }

  for (let i = 0; i < methods.length; i += 1) {
    const method = methods[i];
    const r = await method.run();
    if (r.success) {
      return { success: true, methodUsed: method.name, responseTimeMs: r.responseTimeMs, errorMessage: null };
    }
    // TCP fallback: try next method only if this is ICMP and we have a TCP method
    if (i === methods.length - 1 || method.name !== 'icmp') {
      return { success: false, methodUsed: method.name, responseTimeMs: r.responseTimeMs, errorMessage: null };
    }
  }

  return { success: false, methodUsed: null, responseTimeMs: null, errorMessage: 'check failed' };
}

module.exports = { checkDevice, sleep };