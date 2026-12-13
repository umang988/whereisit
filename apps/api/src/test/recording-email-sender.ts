import { EmailSender, type OutgoingEmail } from '../email/email';

/** Keeps sent emails in memory, so tests can read the codes. */
export class RecordingEmailSender extends EmailSender {
  readonly sent: OutgoingEmail[] = [];
  /** Makes the next send fail, as if SES refused it. */
  failNext = false;

  async send(email: OutgoingEmail): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('SES refused the message');
    }
    this.sent.push(email);
  }

  /** The code in the newest email to `to`. */
  lastCode(to: string): string {
    const email = [...this.sent].reverse().find((e) => e.to === to);
    const code = email?.subject.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`No code was emailed to ${to}`);
    return code;
  }
}
