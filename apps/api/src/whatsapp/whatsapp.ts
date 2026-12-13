import { Logger, Module } from '@nestjs/common';
import { maskPhone } from '../common/phone';
import { ENV, type Env } from '../config/env';

/** A one-time code for a phone number. */
export interface WhatsAppCode {
  /** E.164, for example `+919876543210`. */
  to: string;
  code: string;
}

/** Sends a phone-check code on WhatsApp. Throws when the provider refuses it. */
export abstract class WhatsAppSender {
  abstract sendCode(message: WhatsAppCode): Promise<void>;
}

/** Development: writes the code to the API's log instead of sending it. */
export class ConsoleWhatsAppSender extends WhatsAppSender {
  private readonly logger = new Logger('WhatsApp');

  async sendCode({ to, code }: WhatsAppCode): Promise<void> {
    this.logger.log(`Phone code for ${maskPhone(to)}: ${code}`);
  }
}

export interface CloudApiSettings {
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  templateLanguage: string;
  graphVersion: string;
}

/**
 * Production: Meta's WhatsApp Cloud API with an approved authentication
 * template that has a copy-code button. The code goes in the body and again
 * as the button's parameter, as Meta requires for these templates.
 */
export class CloudApiWhatsAppSender extends WhatsAppSender {
  constructor(
    private readonly settings: CloudApiSettings,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    super();
  }

  async sendCode({ to, code }: WhatsAppCode): Promise<void> {
    const { phoneNumberId, accessToken, templateName, templateLanguage, graphVersion } =
      this.settings;
    const response = await this.fetchFn(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: to.replace(/^\+/, ''),
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLanguage },
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: code }],
              },
            ],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string; code?: number };
      } | null;
      throw new Error(
        `WhatsApp Cloud API ${response.status}: ${body?.error?.message ?? 'no details'} (code ${body?.error?.code ?? '?'})`,
      );
    }
  }
}

@Module({
  providers: [
    {
      provide: WhatsAppSender,
      inject: [ENV],
      useFactory: (env: Env): WhatsAppSender =>
        env.WHATSAPP_TRANSPORT === 'cloud-api'
          ? new CloudApiWhatsAppSender({
              phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
              accessToken: env.WHATSAPP_ACCESS_TOKEN,
              templateName: env.WHATSAPP_TEMPLATE_NAME,
              templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE,
              graphVersion: env.WHATSAPP_GRAPH_VERSION,
            })
          : new ConsoleWhatsAppSender(),
    },
  ],
  exports: [WhatsAppSender],
})
export class WhatsAppModule {}
