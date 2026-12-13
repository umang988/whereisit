import { maskPhone } from '../common/phone';
import { CloudApiWhatsAppSender } from './whatsapp';

const settings = {
  phoneNumberId: '123456789012345',
  accessToken: 'EAAG-test-token',
  templateName: 'phone_code',
  templateLanguage: 'en',
  graphVersion: 'v23.0',
};

describe('maskPhone', () => {
  it('keeps only the last four digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91 ••••• •3210');
  });
});

describe('CloudApiWhatsAppSender', () => {
  it('sends the authentication template with the code in the body and the copy-code button', async () => {
    const fetchFn = vi.fn(async () => new Response('{"messages":[{"id":"wamid.1"}]}'));
    await new CloudApiWhatsAppSender(settings, fetchFn).sendCode({
      to: '+919876543210',
      code: '123456',
    });

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v23.0/123456789012345/messages');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ authorization: 'Bearer EAAG-test-token' });
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'phone_code',
        language: { code: 'en' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: '123456' }] },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: '123456' }],
          },
        ],
      },
    });
  });

  it("fails with Meta's reason when the message is refused", async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response('{"error":{"message":"Template name does not exist","code":132001}}', {
          status: 404,
        }),
    );
    await expect(
      new CloudApiWhatsAppSender(settings, fetchFn).sendCode({ to: '+919876543210', code: '1' }),
    ).rejects.toThrow('WhatsApp Cloud API 404: Template name does not exist (code 132001)');
  });
});
