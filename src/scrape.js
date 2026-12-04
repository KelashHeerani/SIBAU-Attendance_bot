const { chromium } = require('playwright');
const { ABSENCE_LIMIT_MINUTES } = require('./config');

const PORTAL_URL = 'http://sibagrades.iba-suk.edu.pk:86/Default.aspx';
const COURSE_SELECT = '#ContentPlaceHolder1_DpCmscourses';
const SHOW_BUTTON = '#ContentPlaceHolder1_Button1';

class LoginError extends Error {}

function launchBrowser() {
  // On GitHub Actions we use the Chrome that is preinstalled on the runner (PW_CHANNEL=chrome).
  return chromium.launch({ headless: true, channel: process.env.PW_CHANNEL || undefined });
}

/** Logs in as one student and returns [{ subject, used, remaining }]. */
async function scrapeAttendance(browser, cmsId, password) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);

    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' });
    await page.fill('#txtuid', cmsId);
    await page.fill('#txtpwd', password);
    await Promise.all([page.waitForLoadState('networkidle'), page.keyboard.press('Enter')]);

    const attendanceLink = page.locator('a[href*="wpAttendance.aspx"]').first();
    try {
      await attendanceLink.waitFor({ timeout: 20_000 });
    } catch {
      if (await page.locator('#txtpwd').count()) throw new LoginError('Wrong CMS ID or password');
      throw new Error('Portal layout changed: attendance link not found');
    }

    await attendanceLink.click();
    await page.waitForSelector(COURSE_SELECT);

    const subjects = await page.$$eval(`${COURSE_SELECT} option`, opts =>
      opts.filter(o => o.value && o.value !== '0').map(o => ({ value: o.value, name: o.text.trim() }))
    );
    if (!subjects.length) throw new Error('No courses found on the attendance page');

    const report = [];
    for (const subject of subjects) {
      await page.selectOption(COURSE_SELECT, subject.value);
      await page.waitForLoadState('networkidle'); // the dropdown may trigger an ASP.NET postback
      await Promise.all([page.waitForLoadState('networkidle'), page.click(SHOW_BUTTON)]);
      await page.waitForTimeout(1000);

      const used = await page.$$eval('table tr', rows => {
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
  } finally {
    await context.close();
  }
}

module.exports = { launchBrowser, scrapeAttendance, LoginError };
