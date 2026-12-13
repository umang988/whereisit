import {
  appleSignInSchema,
  emailCodeVerifySchema,
  googleSignInSchema,
  emailSchema,
  otpCodeSchema,
  refreshTokenBodySchema,
} from './auth';

/** A published terms version, as the app sends it. */
const TERMS_VERSION = '2026-12-13';

describe('emailSchema', () => {
  it('trims and lower-cases, so one address is one account', () => {
    expect(emailSchema.parse('  Asha.Rao@Example.COM ')).toBe('asha.rao@example.com');
  });

  it.each(['', 'asha', 'asha@', `${'a'.repeat(250)}@example.com`])('rejects %j', (input) => {
    expect(emailSchema.safeParse(input).success).toBe(false);
  });
});

describe('otpCodeSchema', () => {
  it.each(['123456', '123 456', ' 123-456 '])('accepts the pasted form %j', (input) => {
    expect(otpCodeSchema.parse(input)).toBe('123456');
  });

  it.each(['12345', '1234567', '12a456', ''])('rejects %j', (input) => {
    expect(otpCodeSchema.safeParse(input).success).toBe(false);
  });
});

describe('sign-in requests', () => {
  it('default to the cookie transport', () => {
    expect(
      emailCodeVerifySchema.parse({
        email: 'a@example.com',
        code: '123456',
        termsVersion: TERMS_VERSION,
      }).tokenTransport,
    ).toBe('cookie');
  });

  it('carry the terms version the person accepted by continuing (MOD-05)', () => {
    const idToken = 'x'.repeat(40);
    expect(googleSignInSchema.safeParse({ idToken }).success).toBe(false);
    expect(googleSignInSchema.safeParse({ idToken, termsVersion: 'latest' }).success).toBe(false);
    expect(googleSignInSchema.parse({ idToken, termsVersion: TERMS_VERSION }).termsVersion).toBe(
      TERMS_VERSION,
    );
  });

  it('require a nonce for Apple', () => {
    expect(appleSignInSchema.safeParse({ idToken: 'x'.repeat(40) }).success).toBe(false);
  });

  it('accept a refresh with no body (the web sends the cookie)', () => {
    expect(refreshTokenBodySchema.parse(undefined)).toBeUndefined();
    expect(refreshTokenBodySchema.parse({})).toEqual({});
  });
});
