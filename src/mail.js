const nodemailer = require('nodemailer');
const config = require('./config');

let transporter;
function getTransporter() {
  transporter ??= nodemailer.createTransport({
    service: 'gmail',
    auth: { user: config.requireEnv('GMAIL_USER'), pass: config.requireEnv('GMAIL_APP_PASSWORD') }
  });
  return transporter;
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function footer() {
  const bot = process.env.GMAIL_USER;
  const stop = `mailto:${bot}?subject=${config.STOP_SUBJECT}&body=Please%20unsubscribe%20me.`;
  return `<p style="color:#888;font-size:12px;margin-top:24px">
    Sent by your friends' attendance bot. Limit: ${config.ABSENCE_LIMIT_MINUTES} absent minutes per subject.<br>
    Don't want these emails? <a href="${stop}">Unsubscribe</a> (send the email that opens, from this address).
  </p>`;
}

function reportHtml(report, intro = '') {
  const rows = report
    .map(r => {
      const low = r.remaining <= config.LOW_WARNING_MINUTES;
      const color = r.remaining <= 0 ? '#c62828' : low ? '#e65100' : '#2e7d32';
      return `<tr>
        <td style="padding:8px;border-bottom:1px solid #eee">${esc(r.subject)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right">${r.used}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;color:${color};font-weight:${low ? 700 : 400}">
          ${r.remaining}${low ? ' ⚠️' : ''}</td>
      </tr>`;
    })
    .join('');
  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;color:#222">
    ${intro}
    <table style="border-collapse:collapse;width:100%;font-size:14px">
      <tr style="background:#f5f5f5">
        <th style="padding:8px;text-align:left">Subject</th>
        <th style="padding:8px;text-align:right">Used (min)</th>
        <th style="padding:8px;text-align:right">Remaining</th>
      </tr>${rows}
    </table>${footer()}</div>`;
}

function reportText(report) {
  return report.map(r => `${r.subject}: used ${r.used} min, remaining ${r.remaining} min`).join('\n');
}

function reportSubject(report) {
  const low = report.filter(r => r.remaining <= config.LOW_WARNING_MINUTES).length;
  return low
    ? `📊 Attendance: ${low} subject${low > 1 ? 's' : ''} need${low > 1 ? '' : 's'} attention`
    : '📊 Attendance: all subjects OK';
}

function send(to, subject, html, text) {
  return getTransporter().sendMail({
    from: `Attendance Bot <${config.requireEnv('GMAIL_USER')}>`,
    to,
    subject,
    html,
    text
  });
}

function sendReport(to, report, intro) {
  return send(to, reportSubject(report), reportHtml(report, intro), reportText(report));
}

function sendNotice(to, subject, message) {
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;color:#222">
    <p>${esc(message).replace(/\n/g, '<br>')}</p>${footer()}</div>`;
  return send(to, subject, html, message);
}

module.exports = { sendReport, sendNotice };
