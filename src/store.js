// The student list lives in data/students.enc, encrypted with the public key.
// Only the private key (a GitHub secret) can read it, so the public repo shows nothing useful.
const fs = require('fs');
const path = require('path');
const { encrypt, decrypt } = require('./crypto');
const config = require('./config');

function loadStudents() {
  if (!fs.existsSync(config.STORE_FILE)) return [];
  const token = fs.readFileSync(config.STORE_FILE, 'utf8').trim();
  if (!token) return [];
  return decrypt(token, config.privateKey());
}

function saveStudents(students) {
  fs.mkdirSync(path.dirname(config.STORE_FILE), { recursive: true });
  fs.writeFileSync(config.STORE_FILE, encrypt(students, config.PUBLIC_KEY) + '\n');
  writeStatus(students.length);
}

// Public, read by the sign-up page to show how many spots are left.
function writeStatus(count) {
  const status = { count, max: config.MAX_STUDENTS };
  fs.writeFileSync(config.STATUS_FILE, JSON.stringify(status, null, 2) + '\n');
}

module.exports = { loadStudents, saveStudents, writeStatus };
