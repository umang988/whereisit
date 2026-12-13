import {
  displayNameSchema,
  indianMobileSchema,
  phoneCheckVerifySchema,
  updateProfileSchema,
  yearMonthSchema,
} from './users';

describe('indianMobileSchema', () => {
  it.each([
    '9876543210',
    '98765 43210',
    '+91 98765-43210',
    '+919876543210',
    '919876543210',
    '09876543210',
    '0091 98765 43210',
    '(+91) 98765 43210',
  ])('reads %j as +919876543210', (input) => {
    expect(indianMobileSchema.parse(input)).toBe('+919876543210');
  });

  it('keeps a number that starts with 91 itself', () => {
    expect(indianMobileSchema.parse('9123456789')).toBe('+919123456789');
  });

  it.each([
    '',
    '12345',
    '5876543210', // Indian mobiles start with 6 to 9
    '98765432101',
    '+1 415 555 0100',
    '+44 7700 900123',
    '98765abcde',
  ])('rejects %j', (input) => {
    expect(indianMobileSchema.safeParse(input).success).toBe(false);
  });

  it('accepts a pasted code with the number', () => {
    expect(phoneCheckVerifySchema.parse({ phone: '98765 43210', code: '123 456' })).toEqual({
      phone: '+919876543210',
      code: '123456',
    });
  });
});

describe('displayNameSchema', () => {
  it('trims and collapses spaces', () => {
    expect(displayNameSchema.parse('  Asha   Rao ')).toBe('Asha Rao');
  });

  it.each(['', ' ', 'A', 'x'.repeat(61)])('rejects %j', (input) => {
    expect(displayNameSchema.safeParse(input).success).toBe(false);
  });
});

describe('yearMonthSchema', () => {
  it('accepts a past month', () => {
    expect(yearMonthSchema.parse('2019-03')).toBe('2019-03');
  });

  it('accepts this month', () => {
    expect(yearMonthSchema.safeParse(new Date().toISOString().slice(0, 7)).success).toBe(true);
  });

  it.each(['2019-13', '2019-3', '1899-12', '3000-01', 'March 2019'])('rejects %j', (input) => {
    expect(yearMonthSchema.safeParse(input).success).toBe(false);
  });
});

describe('updateProfileSchema', () => {
  const locality = '0193a000-0000-7000-8000-000000000011';
  const base = { displayName: 'Asha', homeLocalityId: locality, inCitySince: null, bornHere: false };

  it('accepts a name alone', () => {
    expect(updateProfileSchema.parse({ ...base, homeLocalityId: null })).toEqual({
      ...base,
      homeLocalityId: null,
    });
  });

  it('accepts a month or "born here", not both', () => {
    expect(updateProfileSchema.safeParse({ ...base, inCitySince: '2024-06' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ ...base, bornHere: true }).success).toBe(true);
    const both = updateProfileSchema.safeParse({ ...base, inCitySince: '2024-06', bornHere: true });
    expect(both.error?.issues.map((issue) => issue.path)).toEqual([['inCitySince']]);
  });

  it('needs a home area for time in the city', () => {
    const result = updateProfileSchema.safeParse({
      ...base,
      homeLocalityId: null,
      bornHere: true,
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['homeLocalityId']]);
  });
});
