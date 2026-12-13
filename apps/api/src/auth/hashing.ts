import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * HMAC-SHA256 with the server's hash secret. For low-entropy values (codes,
 * email addresses, phone numbers): without the secret, a leaked table can't be
 * reversed by trying every code or a list of addresses.
 */
export function keyedHash(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

/**
 * Keyed hash of an E.164 phone number: the lookup key behind "one account per
 * phone" and the phone codes' destination. Never change AUTH_HASH_SECRET once
 * phones are stored, or every number looks new.
 */
export function phoneHash(secret: string, e164: string): string {
  return keyedHash(secret, `phone:${e164}`);
}

/** Plain SHA-256, for random tokens that are already unguessable. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

/** Compares two hashes in constant time. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
