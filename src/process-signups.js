// Reads sign-up / unsubscribe emails from the bot's Gmail inbox and updates the student list.
// Runs every 30 minutes on GitHub Actions.
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const config = require('./config');
const { decrypt } = require('./crypto');
const { loadStudents, saveStudents, writeStatus } = require('./store');
const { launchBrowser, scrapeAttendance, LoginError } = require('./scrape');
const { sendReport, sendNotice } = require('./mail');

const TOKEN_RE = /\[\[\s*(v1\.[A-Za-z0-9_\-.\s]+?)\s*\]\]/;

// Only trust the From address if Gmail verified the sender (stops forged sign-ups/unsubscribes).
// Emails the bot account sent to itself have no such header, but Gmail labels them "Sent".
function senderVerified(parsed, labels, from) {
  if (from === config.requireEnv('GMAIL_USER').toLowerCase() && labels?.has('\\Sent')) return true;
  const results = [].concat(parsed.headers.get('authentication-results') || []).join(' ');
  return /\b(dkim|spf|dmarc)=pass\b/i.test(results);
}

async function main() {
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: config.requireEnv('GMAIL_USER'), pass: config.requireEnv('GMAIL_APP_PASSWORD') },
    logger: false
  });
  await client.connect();

  const students = loadStudents();
  let changed = false;
  let browser;

  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      // Ask Gmail for sign-up/unsubscribe emails only; other mail in the inbox is never opened.
      // Read/unread doesn't matter: handled emails are moved to Trash, so whatever is left still needs processing.
      const query = `subject:(${config.SIGNUP_SUBJECT} OR ${config.STOP_SUBJECT})`;
      const uids = (await client.search({ gmailRaw: query }, { uid: true })) || [];
      const messages = [];
      for (const uid of uids) {
        const msg = await client.fetchOne(uid, { source: true, labels: true }, { uid: true });
        const parsed = await simpleParser(msg.source);
        const subject = (parsed.subject || '').toUpperCase();
        if (subject.includes(config.SIGNUP_SUBJECT) || subject.includes(config.STOP_SUBJECT)) {
          messages.push({ uid, parsed, subject, labels: msg.labels });
        }
      }
      console.log(`${messages.length} sign-up/unsubscribe email(s) to process`);

      for (const { uid, parsed, subject, labels } of messages) {
        const from = parsed.from?.value?.[0]?.address?.toLowerCase();
        let done = true; // false = leave it in the inbox and retry next run

        try {
          if (!from || !senderVerified(parsed, labels, from)) {
            console.log('Skipped: sender could not be verified');
          } else if (subject.includes(config.STOP_SUBJECT)) {
            const before = students.length;
            for (let i = students.length - 1; i >= 0; i--) if (students[i].email === from) students.splice(i, 1);
            if (students.length !== before) {
              changed = true;
              await sendNotice(from, 'You have been unsubscribed', 'Your details have been deleted. You will not get attendance emails any more.');
              console.log('Unsubscribed one student');
            }
          } else {
            const match = (parsed.text || '').match(TOKEN_RE);
            let creds;
            try {
              creds = match && decrypt(match[1], config.privateKey());
            } catch {
              creds = null;
            }
            if (!creds?.cmsId || !creds?.password) {
              await sendNotice(from, 'Sign-up failed', 'We could not read your sign-up. Please sign up again from the website and send the email without changing it.');
            } else {
              const cmsId = String(creds.cmsId).trim();
              const existing = students.find(s => s.email === from || s.cmsId === cmsId);
              if (!existing && students.length >= config.MAX_STUDENTS) {
                await sendNotice(from, 'Sorry, the bot is full', `All ${config.MAX_STUDENTS} spots are taken, so we could not add you.`);
                console.log('Rejected: full');
              } else {
                browser ??= await launchBrowser();
                try {
                  const report = await scrapeAttendance(browser, cmsId, creds.password);
                  if (existing) Object.assign(existing, { cmsId, password: creds.password, email: from });
                  else students.push({ cmsId, password: creds.password, email: from, addedAt: new Date().toISOString() });
                  changed = true;
                  await sendReport(
                    from,
                    report,
                    `<h2 style="margin:0 0 8px">✅ You're signed up!</h2><p>You'll get this report every day. Here is your attendance right now:</p>`
                  );
                  console.log(existing ? 'Updated one student' : 'Added one student');
                } catch (err) {
                  if (!(err instanceof LoginError)) throw err;
                  await sendNotice(from, 'Sign-up failed: wrong CMS ID or password', 'The portal did not accept your CMS ID or password. Please check them and sign up again.');
                  console.log('Rejected: wrong login');
                }
              }
            }
          }
        } catch (err) {
          done = false;
          console.error('Will retry next run:', err.message);
        }

        if (done) {
          // Move to Trash so the (encrypted) sign-up email doesn't stay in the inbox.
          await client.messageMove(uid, '[Gmail]/Trash', { uid: true }).catch(() => client.messageDelete(uid, { uid: true }));
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    if (browser) await browser.close();
    await client.logout().catch(() => {});
  }

  if (changed) saveStudents(students);
  else writeStatus(students.length);
  console.log(`Students: ${students.length}/${config.MAX_STUDENTS}`);
}

main().catch(err => {
  console.error('❌ Sign-up processing failed:', err);
  process.exit(1);
});
