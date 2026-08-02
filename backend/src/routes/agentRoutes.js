const express = require('express');
const { requireAgent } = require('../middleware/agentAuth');
const { getAgentDevices, submitCheckResults } = require('../controllers/agentController');

const router = express.Router();

router.get('/devices', requireAgent, getAgentDevices);
router.post('/check-results', requireAgent, submitCheckResults);

module.exports = router;