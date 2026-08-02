const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const { listLocations, createLocation } = require('../controllers/locationController');

const router = express.Router();

router.use(requireAuth);

router.get('/', listLocations);
router.post('/', requireRole('admin'), createLocation);

module.exports = router;
