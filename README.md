# 📊 Attendance Alerts

Emails IBA Sukkur CMS attendance reports (absent minutes per subject, out of 600) to a small group of friends every morning. Limited to **20 students**.

- **Sign-up page** (`docs/`) is hosted on GitHub Pages.
- **The bot** runs on GitHub Actions: no server needed.

## How it works

1. A student enters their CMS ID and password on the website. The page **encrypts them in the browser** with the bot's public key.
2. The page opens an email to the bot's Gmail containing only the encrypted text. The student sends it from the address where they want reports.
3. Every 30 minutes, **Process sign-ups** reads the bot's inbox, decrypts the sign-up, checks the login on the portal, adds the student (up to 20) and replies with their first report.
4. Every day at about 7:00 AM (PKT; the job starts at 6:45), **Daily attendance reports** emails each student their report.
5. Students unsubscribe by sending an `ATTENDANCE-STOP` email (link on the site and in every report).

Student data is kept in `data/students.enc`, encrypted. Only the private key (a GitHub secret) can read it. `docs/status.json` only shows how many spots are taken.

## Setup (once)

1. **Bot Gmail:** turn on 2-Step Verification, then create an App Password at <https://myaccount.google.com/apppasswords>.
2. **Repository secrets** (Settings → Secrets and variables → Actions):
   | Secret | Value |
   |---|---|
   | `GMAIL_USER` | the bot Gmail address |
   | `GMAIL_APP_PASSWORD` | the 16-letter App Password |
   | `PRIVATE_KEY` | contents of the private key `.pem` file (kept outside this repo) |
3. Put the bot Gmail address in `docs/config.json` as `botEmail`.
4. **GitHub Pages:** Settings → Pages → Deploy from branch → `main` / `docs`.

## Local testing

Create a `.env` file (gitignored):

```
PORTAL_ID=your-cms-id
PORTAL_PASSWORD=your-password
GMAIL_USER=bot@gmail.com
GMAIL_APP_PASSWORD=xxxxxxxxxxxxxxxx
PRIVATE_KEY_FILE=C:/path/outside/repo/private-key.pem
```

```
npm install
npx playwright install chromium
npm test                # print your report
npm test -- --email     # also email it to GMAIL_USER
```

> Not an official university service. Each student's password is only used to read their own attendance.
