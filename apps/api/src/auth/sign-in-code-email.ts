import type { OutgoingEmail } from '../email/email';

const APP_NAME = 'WhereIsIt';

/**
 * The sign-in code email. The code leads the subject so it shows in the
 * notification and phones can offer to fill it in. No links: a code email with
 * links teaches people to click links in code emails.
 */
export function signInCodeEmail(to: string, code: string, validMinutes: number): OutgoingEmail {
  const subject = `${code} is your ${APP_NAME} sign-in code`;
  const lines = [
    `Your ${APP_NAME} sign-in code is ${code}`,
    `It works for ${validMinutes} minutes.`,
    `If you didn't ask for it, ignore this email: nobody can sign in without the code. ${APP_NAME} will never ask you to share it.`,
  ];
  const html = `<!doctype html>
<html lang="en">
  <body style="font-family: system-ui, sans-serif; font-size: 16px; line-height: 1.5; color: #1a1a1a">
    <p>Your ${APP_NAME} sign-in code is</p>
    <p style="font-size: 32px; font-weight: 700; letter-spacing: 4px; font-family: ui-monospace, monospace">${code}</p>
    <p>${lines[1]}</p>
    <p>${lines[2]}</p>
  </body>
</html>`;
  return { to, subject, text: lines.join('\n\n'), html };
}
