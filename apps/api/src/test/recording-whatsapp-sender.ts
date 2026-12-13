import { type WhatsAppCode, WhatsAppSender } from '../whatsapp/whatsapp';

/** Keeps sent phone codes in memory, so tests can read them. */
export class RecordingWhatsAppSender extends WhatsAppSender {
  readonly sent: WhatsAppCode[] = [];
  /** Makes the next send fail, as if Meta refused it. */
  failNext = false;

  async sendCode(message: WhatsAppCode): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('WhatsApp refused the message');
    }
    this.sent.push(message);
  }

  /** The newest code sent to `to` (E.164). */
  lastCode(to: string): string {
    const message = [...this.sent].reverse().find((m) => m.to === to);
    if (!message) throw new Error(`No code was sent to ${to}`);
    return message.code;
  }
}
