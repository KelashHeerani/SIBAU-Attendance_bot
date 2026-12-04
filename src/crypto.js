// Hybrid encryption: a random AES-256-GCM key encrypts the data, and RSA-OAEP (SHA-256)
// encrypts that key. Same format as docs/app.js produces in the browser:
//   v1.<rsa-encrypted key>.<iv>.<ciphertext + 16-byte GCM tag>   (all base64url)
const crypto = require('crypto');

const RSA = { padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };

function encrypt(value, publicKeyPem) {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
    cipher.getAuthTag()
  ]);
  const encKey = crypto.publicEncrypt({ key: publicKeyPem, ...RSA }, key);
  return ['v1', encKey, iv, ct].map(p => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

function decrypt(token, privateKeyPem) {
  const [version, encKey, iv, data] = token.replace(/\s+/g, '').split('.');
  if (version !== 'v1' || !encKey || !iv || !data) throw new Error('Unrecognised encrypted data');
  const key = crypto.privateDecrypt({ key: privateKeyPem, ...RSA }, Buffer.from(encKey, 'base64url'));
  const buf = Buffer.from(data, 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(buf.subarray(-16));
  const plain = Buffer.concat([decipher.update(buf.subarray(0, -16)), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

module.exports = { encrypt, decrypt };
