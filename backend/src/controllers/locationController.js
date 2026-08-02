const { getCollection } = require('../config/db');
const { logAction } = require('../services/auditService');

async function listLocations(req, res) {
  const locations = await getCollection('locations').find({}).sort({ name: 1 }).toArray();
  return res.json(locations);
}

async function createLocation(req, res) {
  const { name, buildingBlock } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Location name is required' });
  }

  try {
    const result = await getCollection('locations').insertOne({
      name: String(name).trim(),
      buildingBlock: buildingBlock || '',
      createdAt: new Date(),
    });
    const location = await getCollection('locations').findOne({ _id: result.insertedId });

    await logAction({
      actorUserId: req.user._id,
      action: 'location.create',
      targetType: 'location',
      targetId: result.insertedId,
      details: { name: location.name },
    });

    return res.status(201).json(location);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A location with this name already exists' });
    }
    throw err;
  }
}

module.exports = { listLocations, createLocation };
