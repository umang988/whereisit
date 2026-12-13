/** `+919876543210` as `+91 ••••• •3210`: for logs, and for showing people their own number. */
export function maskPhone(e164: string): string {
  return `+91 ••••• •${e164.slice(-4)}`;
}
