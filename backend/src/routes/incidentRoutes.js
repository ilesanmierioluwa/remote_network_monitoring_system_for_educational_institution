const express = require('express');
const { requireAuth } = require('../middleware/auth');
const {
  listIncidents,
  acknowledgeIncident,
  resolveIncident,
} = require('../controllers/incidentController');

const router = express.Router();

router.use(requireAuth);

router.get('/', listIncidents);
router.patch('/:id/acknowledge', acknowledgeIncident);
router.patch('/:id/resolve', resolveIncident);

module.exports = router;
