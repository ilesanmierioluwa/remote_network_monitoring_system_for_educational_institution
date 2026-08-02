require('dotenv').config();

const env = {
  port: process.env.PORT || 4000,
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  brevoApiKey: process.env.BREVO_API_KEY,
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL || 'campuswatch@example.com',
  escalationWindowMinutes: Number(process.env.ESCALATION_WINDOW_MINUTES) || 30,
  agentToken: process.env.AGENT_TOKEN || null,
  nodeEnv: process.env.NODE_ENV || 'development',
};

function assertEnv() {
  const required = ['MONGODB_URI', 'JWT_SECRET'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }
}

module.exports = { env, assertEnv };
