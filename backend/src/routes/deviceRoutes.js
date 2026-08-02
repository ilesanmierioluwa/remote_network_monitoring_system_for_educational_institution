const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const {
  upload,
  listDevices,
  createDevice,
  bulkImportDevices,
  patchDevice,
  deleteDevice,
  listChecks,
  createMaintenanceWindowForDevice,
  listMaintenanceWindowsForDevice,
} = require('../controllers/deviceController');
const { getDeviceStats } = require('../controllers/reportController');

const router = express.Router();

router.use(requireAuth);

router.get('/', listDevices);
router.post('/', createDevice);
router.post('/bulk-import', upload.single('file'), bulkImportDevices);
router.get('/:id', async (req, res) => {
  const { ObjectId } = require('mongodb');
  const { getCollection } = require('../config/db');
  if (!ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid device id' });
  }
  const device = await getCollection('devices').findOne({ _id: new ObjectId(req.params.id) });
  if (!device) return res.status(404).json({ error: 'Device not found' });
  return res.json(device);
});
router.patch('/:id', patchDevice);
router.delete('/:id', requireRole('admin'), deleteDevice);
router.get('/:id/checks', listChecks);
router.get('/:id/stats', getDeviceStats);
router.get('/:id/maintenance-windows', listMaintenanceWindowsForDevice);
router.post('/:id/maintenance-windows', createMaintenanceWindowForDevice);

module.exports = router;
