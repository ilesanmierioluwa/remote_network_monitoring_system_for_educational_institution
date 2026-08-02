const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { mttrReport, uptimeReport } = require('../controllers/reportController');

const router = express.Router();

router.use(requireAuth);

router.get('/mttr', mttrReport);
router.get('/uptime', uptimeReport);

module.exports = router;
