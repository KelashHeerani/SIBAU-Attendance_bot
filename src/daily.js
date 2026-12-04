// Sends every signed-up student their attendance report. Runs once a day on GitHub Actions.
const { loadStudents } = require('./store');
const { launchBrowser, scrapeAttendance, LoginError } = require('./scrape');
const { sendReport, sendNotice } = require('./mail');

async function processStudent(browser, student) {
  const report = await scrapeAttendance(browser, student.cmsId, student.password);
  await sendReport(student.email, report);
}

async function main() {
  const students = loadStudents();
  console.log(`Sending reports to ${students.length} student(s)`);
  if (!students.length) return;

  const browser = await launchBrowser();
  const retry = [];
  let failed = 0;

  try {
    for (const [i, student] of students.entries()) {
      try {
        await processStudent(browser, student);
        console.log(`#${i + 1}: sent`);
      } catch (err) {
        if (err instanceof LoginError) {
          console.log(`#${i + 1}: login rejected`);
          await sendNotice(
            student.email,
            '⚠️ Attendance bot could not log in',
            'The portal did not accept your saved CMS ID or password (did you change your password?). Please sign up again on the website with your new password.'
          ).catch(e => console.error(`#${i + 1}: notice failed: ${e.message}`));
        } else {
          console.log(`#${i + 1}: error (${err.message}), will retry`);
          retry.push([i, student]);
        }
      }
    }

    // One retry for temporary portal problems.
    for (const [i, student] of retry) {
      try {
        await processStudent(browser, student);
        console.log(`#${i + 1}: sent on retry`);
      } catch (err) {
        failed++;
        console.error(`#${i + 1}: failed again (${err.message})`);
        await sendNotice(
          student.email,
          '⚠️ Attendance report unavailable today',
          'The university portal had a problem today, so your report could not be fetched. The bot will try again tomorrow.'
        ).catch(() => {});
      }
    }
  } finally {
    await browser.close();
  }

  if (failed) process.exitCode = 1;
}

main().catch(err => {
  console.error('❌ Daily run failed:', err);
  process.exit(1);
});
