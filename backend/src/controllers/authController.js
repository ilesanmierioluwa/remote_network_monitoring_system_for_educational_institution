const bcrypt = require('bcrypt');
const { getCollection } = require('../config/db');
const { signToken } = require('../middleware/auth');
const { logAction } = require('../services/auditService');

async function login(req, res) {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await getCollection('users').findOne({ email: String(email).toLowerCase().trim() });
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  if (!passwordOk) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken(user);

  await logAction({
    actorUserId: user._id,
    action: 'auth.login',
    targetType: 'user',
    targetId: user._id,
    details: { email: user.email },
  });

  return res.json({
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedLocationIds: user.assignedLocationIds || [],
    },
  });
}

module.exports = { login };
