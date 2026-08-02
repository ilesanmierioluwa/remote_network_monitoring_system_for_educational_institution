const express = require('express');
const { apiLimiter } = require('../middleware/rateLimit');

const authRoutes = require('./authRoutes');
const agentRoutes = require('./agentRoutes');
const locationRoutes = require('./locationRoutes');
const deviceRoutes = require('./deviceRoutes');
const incidentRoutes = require('./incidentRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const reportRoutes = require('./reportRoutes');

const router = express.Router();

router.use(apiLimiter);
router.use('/auth', authRoutes);
router.use('/agent', agentRoutes);
router.use('/locations', locationRoutes);
router.use('/devices', deviceRoutes);
router.use('/incidents', incidentRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);

module.exports = router;
