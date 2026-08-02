const http = require('http');
const express = require('express');
const cors = require('cors');
const { env, assertEnv } = require('./config/env');
const { connectDB, disconnectDB, ensureIndexes, getCollection } = require('./config/db');
const routes = require('./routes');
const scheduler = require('./services/schedulerService');
const incidentService = require('./services/incidentService');
const alertService = require('./services/alertService');
const { initSocket, emit } = require('./sockets/socketHandlers');

async function startServer() {
  assertEnv();

  await connectDB();
  await ensureIndexes();
  console.log('MongoDB connected, indexes ensured.');

  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

  app.use('/api', routes);

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    console.error('[server] unhandled error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  });

  const server = http.createServer(app);
  initSocket(server, '*');

  scheduler.setOnCheckResult(async (device, result) => {
    const previousStatus = device.currentStatus;
    await incidentService.processCheckResult(device, result);

    emit('check:result', { deviceId: device._id, result });

    const fresh = await getCollection('devices').findOne({ _id: device._id });
    if (fresh && fresh.currentStatus !== previousStatus) {
      emit('device:statusChanged', {
        deviceId: device._id,
        oldStatus: previousStatus,
        newStatus: fresh.currentStatus,
      });
    }
  });

  incidentService.setEmitHandler((event, payload) => {
    emit(event, payload);
  });

  incidentService.setAlertHandler((event, payload) => {
    if (event === 'incident:opened') return alertService.handleIncidentOpened(payload);
    if (event === 'incident:correlated') return alertService.handleIncidentCorrelated(payload);
    if (event === 'incident:resolved') return alertService.handleIncidentResolved(payload);
    return null;
  });

  const scheduledCount = await scheduler.startScheduler();
  console.log(`Scheduler started for ${scheduledCount} active device(s).`);

  alertService.startEscalationChecker();
  console.log('Escalation checker started.');

  server.listen(env.port, () => {
    console.log(`CampusWatch backend listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('\nShutting down...');
    scheduler.stopScheduler();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

module.exports = { startServer };

if (require.main === module) {
  (async () => {
    const { disconnectDB } = require('./config/db');
    global.__campuswatchDisconnect = disconnectDB;
    const server = await startServer();
    module.exports.server = server;
  })().catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}
