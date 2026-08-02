const readline = require('readline');
const bcrypt = require('bcrypt');
const { connectWithRetry, disconnectDB, ensureIndexes, getCollection } = require('../src/config/db');
const { assertEnv } = require('../src/config/env');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function main() {
  assertEnv();
  await connectWithRetry();
  await ensureIndexes();

  const name = (await ask('Full name: ')).trim();
  const email = (await ask('Email: ')).trim().toLowerCase();
  const password = await ask('Password: ');
  const role = (await ask('Role (admin/ict_staff) [admin]: ')).trim() || 'admin';

  if (!name || !email || password.length < 6) {
    console.error('Name, valid email, and a password of at least 6 characters are required.');
    process.exit(1);
  }
  if (!['admin', 'ict_staff'].includes(role)) {
    console.error('Role must be admin or ict_staff.');
    process.exit(1);
  }

  const users = getCollection('users');
  const existing = await users.findOne({ email });
  if (existing) {
    console.error('A user with that email already exists.');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await users.insertOne({
    name,
    email,
    passwordHash,
    role,
    assignedLocationIds: [],
    isActive: true,
    createdAt: new Date(),
  });

  console.log(`Created ${role} user: ${name} <${email}> (id: ${result.insertedId})`);
  await disconnectDB();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
