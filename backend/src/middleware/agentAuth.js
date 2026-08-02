const { env } = require('../config/env');

function requireAgent(req, res, next) {
  const provided = req.get('x-agent-token');
  if (!env.agentToken) {
    return res.status(500).json({ error: 'AGENT_TOKEN not configured on server' });
  }
  if (!provided || provided !== env.agentToken) {
    return res.status(403).json({ error: 'Invalid agent token' });
  }
  next();
}

module.exports = { requireAgent };