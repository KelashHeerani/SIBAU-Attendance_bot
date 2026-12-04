const { chromium } = require('playwright');
const { ABSENCE_LIMIT_MINUTES } = require('./config');

const PORTAL_URL = 'http://sibagrades.iba-suk.edu.pk:86/Default.aspx';
const COURSE_SELECT = '#ContentPlaceHolder1_DpCmscourses';
const SHOW_BUTTON = '#ContentPlaceHolder1_Button1';
const GRID_ROWS = '[id$="RadGrid1_ctl00"] tr'; // the attendance table

class LoginError extends Error {}

function launchBrowser() {
  // On GitHub Actions we use the Chrome that is preinstalled on the runner (PW_CHANNEL=chrome).
  return chromium.launch({ headless: true, channel: process.env.PW_CHANNEL || undefined });
}

/** Logs in as one student and returns [{ subject, used, remaining }]. */
async function scrapeAttendance(browser, cmsId, password) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(90_000);
  let step = 'opening portal';
  try {
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' });

    step = 'logging in';
    await page.fill('#txtuid', cmsId);
    await page.fill('#txtpwd', password);
    await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);

    const attendanceLink = page.locator('a[href*="wpAttendance.aspx"]').first();
    try {
      await attendanceLink.waitFor({ timeout: 30_000 });
    } catch {
      if (await page.locator('#txtpwd').count()) throw new LoginError('Wrong CMS ID or password');
      throw new Error('attendance link not found after login');
    }

    step = 'opening attendance page';
    await Promise.all([page.waitForEvent('load'), attendanceLink.click()]);
    await page.waitForSelector(COURSE_SELECT);

    const subjects = await page.$$eval(`${COURSE_SELECT} option`, opts =>
      opts.filter(o => o.value && o.value !== '0').map(o => ({ value: o.value, name: o.text.trim() }))
    );
    if (!subjects.length) throw new Error('no courses found on the attendance page');

    const report = [];
    for (const subject of subjects) {
      step = `reading "${subject.name}"`;
      await page.selectOption(COURSE_SELECT, subject.value); // no postback here
      // The button submits the form and reloads the page with that course's attendance.
      await Promise.all([page.waitForEvent('load'), page.click(SHOW_BUTTON)]);
      await page.waitForSelector(COURSE_SELECT);

      const used = await page.$$eval(GRID_ROWS, rows => {
        let total = 0;
        for (const row of rows) {
          const cells = row.querySelectorAll('td');
          if (cells.length < 5) continue;
          const status = cells[3].innerText.trim().toLowerCase();
          const minutes = parseInt(cells[4].innerText.trim(), 10);
          if (status === 'absent' && !isNaN(minutes)) total += minutes;
        }
        return total;
      });

      report.push({ subject: subject.name, used, remaining: ABSENCE_LIMIT_MINUTES - used });
    }
    return report;
  } catch (err) {
    if (err instanceof LoginError) throw err;
    const where = page.url().replace(/\?.*$/, '');
    throw new Error(`${step} failed (${where}): ${err.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
}

module.exports = { launchBrowser, scrapeAttendance, LoginError };
