const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Local runs read .env; GitHub Actions passes secrets as env variables instead.
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function privateKey() {
  if (process.env.PRIVATE_KEY) return process.env.PRIVATE_KEY;
  if (process.env.PRIVATE_KEY_FILE) return fs.readFileSync(process.env.PRIVATE_KEY_FILE, 'utf8');
  throw new Error('Missing PRIVATE_KEY (or PRIVATE_KEY_FILE for local runs)');
}

module.exports = {
  ROOT,
  MAX_STUDENTS: Number(process.env.MAX_STUDENTS || 20),
  ABSENCE_LIMIT_MINUTES: 600,
  LOW_WARNING_MINUTES: 120,
  STORE_FILE: path.join(ROOT, 'data', 'students.enc'),
  STATUS_FILE: path.join(ROOT, 'docs', 'status.json'),
  PUBLIC_KEY: fs.readFileSync(path.join(ROOT, 'docs', 'public-key.pem'), 'utf8'),
  SIGNUP_SUBJECT: 'ATTENDANCE-SIGNUP',
  STOP_SUBJECT: 'ATTENDANCE-STOP',
  requireEnv,
  privateKey
};
