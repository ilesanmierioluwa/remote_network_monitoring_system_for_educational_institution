const jwt = require('jsonwebtoken');
const { ObjectId } = require('mongodb');
const { env } = require('../config/env');
const { getCollection } = require('../config/db');

function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await getCollection('users').findOne({ _id: new ObjectId(payload.sub) });
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth, signToken };
