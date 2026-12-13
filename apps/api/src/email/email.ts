import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends one email. Throws when the provider refuses it. */
export abstract class EmailSender {
  abstract send(email: OutgoingEmail): Promise<void>;
}

/** Development: writes the email to the API's log instead of sending it. */
export class ConsoleEmailSender extends EmailSender {
  private readonly logger = new Logger('Email');

  async send(email: OutgoingEmail): Promise<void> {
    this.logger.log(`To ${email.to}: ${email.subject}\n${email.text}`);
  }
}

/** Production: Amazon SES (API v2). The sender's domain needs SPF, DKIM and DMARC. */
export class SesEmailSender extends EmailSender {
  private readonly client: SESv2Client;

  constructor(
    region: string,
    private readonly from: string,
  ) {
    super();
    this.client = new SESv2Client({ region });
  }

  async send(email: OutgoingEmail): Promise<void> {
    const charset = 'UTF-8';
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.from,
        Destination: { ToAddresses: [email.to] },
        Content: {
          Simple: {
            Subject: { Data: email.subject, Charset: charset },
            Body: {
              Text: { Data: email.text, Charset: charset },
              Html: { Data: email.html, Charset: charset },
            },
          },
        },
      }),
    );
  }
}

@Module({
  providers: [
    {
      provide: EmailSender,
      inject: [ENV],
      useFactory: (env: Env): EmailSender =>
        env.EMAIL_TRANSPORT === 'ses'
          ? new SesEmailSender(env.AWS_REGION, env.EMAIL_FROM)
          : new ConsoleEmailSender(),
    },
  ],
  exports: [EmailSender],
})
export class EmailModule {}
