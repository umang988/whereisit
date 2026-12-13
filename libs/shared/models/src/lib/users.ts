import { z } from 'zod';
import { otpCodeSchema, type UserRole } from './auth';
import type { AreaDto } from './geo';

/**
 * An Indian mobile number (AUTH-08: +91 only at launch), as typed or pasted:
 * spaces, dashes and brackets are dropped, and a leading +91, 0091, 91 or 0
 * is removed. The result is E.164, for example `+919876543210`.
 */
export const indianMobileSchema = z
  .string()
  .max(24)
  .transform((value) => value.replace(/[\s\-().]/g, ''))
  .transform((value) => value.replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'))
  .transform((digits) => `+91${digits}`);

export const phoneCheckStartSchema = z.object({ phone: indianMobileSchema });
export type PhoneCheckStartRequest = z.input<typeof phoneCheckStartSchema>;

export const phoneCheckVerifySchema = z.object({
  phone: indianMobileSchema,
  code: otpCodeSchema,
});
export type PhoneCheckVerifyRequest = z.input<typeof phoneCheckVerifySchema>;

/** The name other people see on requests and suggestions. Inner spaces are collapsed. */
export const displayNameSchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Enter at least 2 characters')
      .max(60, 'Use 60 characters or fewer'),
  );

/** The latest year and month anyone can be in, whatever their time zone. */
function latestYearMonth(now = Date.now()): string {
  return new Date(now + 14 * 3_600_000).toISOString().slice(0, 7);
}

/** A month, as `YYYY-MM`: when the person moved to the city. */
export const yearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month and year')
  .refine((value) => value >= '1900-01', 'Choose a year from 1900')
  .refine((value) => value <= latestYearMonth(), "That's in the future");

/**
 * The whole editable profile (AUTH-03), sent in full on every save. Time in
 * the city is either "since" a month or "born and raised here", and needs a
 * home area to be about.
 */
export const updateProfileSchema = z
  .object({
    displayName: displayNameSchema,
    homeLocalityId: z.uuid().nullable(),
    inCitySince: yearMonthSchema.nullable(),
    bornHere: z.boolean(),
  })
  .superRefine((profile, ctx) => {
    if (profile.bornHere && profile.inCitySince) {
      ctx.addIssue({
        code: 'custom',
        path: ['inCitySince'],
        message: 'Choose either a month or "born and raised here"',
      });
    }
    if ((profile.bornHere || profile.inCitySince) && !profile.homeLocalityId) {
      ctx.addIssue({ code: 'custom', path: ['homeLocalityId'], message: 'Choose your home area' });
    }
  });
export type UpdateProfileRequest = z.input<typeof updateProfileSchema>;

/** Sets the profile photo to an uploaded, completed image (purpose `avatar`). */
export const setProfilePhotoSchema = z.object({ mediaId: z.uuid() });
export type SetProfilePhotoRequest = z.input<typeof setProfilePhotoSchema>;

/**
 * Someone as other people see them, next to their requests and suggestions:
 * their name, photo and time in their home city. Never their home locality,
 * email or phone.
 */
export interface PersonDto {
  id: string;
  /** Null for an account that never set a name. */
  displayName: string | null;
  photoUrl: string | null;
  /** The city their time in the city is about. Null until they choose a home area. */
  homeCity: string | null;
  /** `YYYY-MM`, the month they moved to their home city. */
  inCitySince: string | null;
  bornHere: boolean;
}

/** A verified phone, as its owner sees it. Never shown to anyone else. */
export interface VerifiedPhoneDto {
  /** For example `+91 ••••• •3210`. */
  masked: string;
  verifiedAt: string;
}

/** The signed-in person, as they see themselves. */
export interface MeDto {
  id: string;
  /** Verified email, or null (for example an Apple sign-in that hid the address and matched no account). */
  email: string | null;
  /** Null until they set one (email-code accounts start without a name). */
  displayName: string | null;
  /** Their profile photo, resized and without metadata. Null until they add one. */
  photoUrl: string | null;
  roles: UserRole[];
  /** Where they live. Null until they choose it. */
  homeArea: AreaDto | null;
  /** `YYYY-MM`, the month they moved to their home city. */
  inCitySince: string | null;
  /** Born and raised in their home city. */
  bornHere: boolean;
  /** Null until verified (AUTH-08). Suggestions, votes and confirmations need it. */
  phone: VerifiedPhoneDto | null;
  /** The version of the terms and community guidelines they accepted at their latest sign-in. */
  termsVersion: string | null;
}
