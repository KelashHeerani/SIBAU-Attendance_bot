// Sign-up page logic. Encrypts the CMS ID + password in the browser with the bot's public key
// (RSA-OAEP + AES-GCM, same format as src/crypto.js), then opens an email to the bot.
(async () => {
  const $ = id => document.getElementById(id);
  const show = (id, on = true) => $(id).classList.toggle('hidden', !on);

  const b64url = buf =>
    btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  async function importPublicKey(pem) {
    const body = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(body), c => c.charCodeAt(0));
    return crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  }

  async function encrypt(value, publicKey) {
    const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(value));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, data); // includes 16-byte tag
    const rawKey = await crypto.subtle.exportKey('raw', aesKey);
    const encKey = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey);
    return ['v1', b64url(encKey), b64url(iv), b64url(ct)].join('.');
  }

  const fetchNoCache = url => fetch(url, { cache: 'no-store' });
  let config, status, publicKey;
  try {
    [config, status] = await Promise.all([
      fetchNoCache('config.json').then(r => r.json()),
      fetchNoCache('status.json').then(r => r.json())
    ]);
    publicKey = await importPublicKey(await fetchNoCache('public-key.pem').then(r => r.text()));
  } catch (e) {
    show('setupCard');
    $('spots').textContent = '–';
    return;
  }

  const bot = config.botEmail;
  $('spots').textContent = `${status.count} / ${status.max}`;
  $('spotsBar').style.width = `${Math.min(100, (status.count / status.max) * 100)}%`;
  $('stopLink').href = `mailto:${bot}?subject=ATTENDANCE-STOP&body=${encodeURIComponent('Please unsubscribe me.')}`;

  if (!bot) return show('setupCard');
  if (status.count >= status.max) return show('fullCard');
  show('signupForm');

  $('signupForm').addEventListener('submit', async e => {
    e.preventDefault();
    show('formError', false);
    const cmsId = $('cmsId').value.trim();
    const password = $('password').value;
    if (!cmsId || !password) return;

    $('submitBtn').disabled = true;
    try {
      const token = await encrypt({ cmsId, password, at: Date.now() }, publicKey);
      const body = `Please send this email without changing it.\n\n[[${token}]]\n`;
      const subject = 'ATTENDANCE-SIGNUP';
      const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

      $('mailtoLink').href = `mailto:${bot}?${q}`;
      $('gmailLink').href = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(bot)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      $('botEmailText').textContent = bot;
      $('tokenText').value = body;

      $('password').value = '';
      show('signupForm', false);
      show('sendCard');
      $('sendCard').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      $('formError').textContent = 'Something went wrong while encrypting. Please try another browser.';
      show('formError');
    } finally {
      $('submitBtn').disabled = false;
    }
  });

  $('copyBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('tokenText').value);
    $('copyBtn').textContent = 'Copied ✓';
  });
})();
