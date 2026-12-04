// Local test: scrapes the account in .env (PORTAL_ID / PORTAL_PASSWORD) and prints the report.
//   npm test                 -> print only
//   npm test -- --email      -> also email it to GMAIL_USER
require('./config');
const { launchBrowser, scrapeAttendance } = require('./scrape');
const { sendReport } = require('./mail');

(async () => {
  const { PORTAL_ID, PORTAL_PASSWORD, GMAIL_USER } = process.env;
  if (!PORTAL_ID || !PORTAL_PASSWORD) throw new Error('Set PORTAL_ID and PORTAL_PASSWORD in .env');

  const browser = await launchBrowser();
  try {
    const report = await scrapeAttendance(browser, PORTAL_ID, PORTAL_PASSWORD);
    console.table(report);
    if (process.argv.includes('--email')) {
      await sendReport(GMAIL_USER, report);
      console.log(`✅ Emailed to ${GMAIL_USER}`);
    }
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error('❌', err.message);
  process.exit(1);
});
