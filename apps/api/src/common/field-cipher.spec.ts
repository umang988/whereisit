import { FieldCipher } from './field-cipher';

const key = Buffer.alloc(32, 7).toString('base64');

describe('FieldCipher', () => {
  it('round-trips a value', () => {
    const cipher = new FieldCipher(key);
    expect(cipher.decrypt(cipher.encrypt('+919876543210'))).toBe('+919876543210');
  });

  it('never stores the plain value, and encrypts the same value differently each time', () => {
    const cipher = new FieldCipher(key);
    const first = cipher.encrypt('+919876543210');
    expect(first).toMatch(/^v1\./);
    expect(first).not.toContain('9876543210');
    expect(cipher.encrypt('+919876543210')).not.toBe(first);
  });

  it('refuses a changed value or another key', () => {
    const cipher = new FieldCipher(key);
    const stored = cipher.encrypt('+919876543210');
    const [version, iv, tag, data] = stored.split('.');
    const flipped = Buffer.from(data, 'base64url');
    flipped[0] ^= 1;
    expect(() => cipher.decrypt([version, iv, tag, flipped.toString('base64url')].join('.'))).toThrow();
    expect(() => new FieldCipher(Buffer.alloc(32, 8).toString('base64')).decrypt(stored)).toThrow();
    expect(() => cipher.decrypt('plain text')).toThrow('Not a value encrypted by FieldCipher');
  });

  it('needs a 32-byte key', () => {
    expect(() => new FieldCipher(Buffer.alloc(16).toString('base64'))).toThrow('32-byte key');
  });
});
