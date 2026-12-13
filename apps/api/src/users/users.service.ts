import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import type { MeDto, updateProfileSchema, ValidationErrorDto } from '@whereisit/shared-models';
import { and, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { phoneHash } from '../auth/hashing';
import { FieldCipher } from '../common/field-cipher';
import { maskPhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type User, users } from '../db/schema';
import { GeoService } from '../geo/geo.service';

export interface NewUser {
  /** A verified address, or null. */
  email: string | null;
  displayName: string | null;
  /** The terms version accepted by signing up. */
  termsVersion: string;
}

export type ProfileUpdate = z.output<typeof updateProfileSchema>;

/** Owns the `users` table. Other modules go through this service. */
@Injectable()
export class UsersService {
  private readonly logger = new Logger('UsersService');
  private readonly cipher: FieldCipher;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly geo: GeoService,
  ) {
    this.cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY);
  }

  async findById(id: string, executor: Executor = this.db): Promise<User | undefined> {
    const [user] = await executor.select().from(users).where(eq(users.id, id)).limit(1);
    return user;
  }

  /** The account holding this verified address (stored lower case). */
  async findByVerifiedEmail(
    email: string,
    executor: Executor = this.db,
  ): Promise<User | undefined> {
    const [user] = await executor.select().from(users).where(eq(users.email, email)).limit(1);
    return user;
  }

  async create(values: NewUser, executor: Executor = this.db): Promise<User> {
    const now = new Date();
    const [user] = await executor
      .insert(users)
      .values({
        email: values.email,
        emailVerifiedAt: values.email ? now : null,
        displayName: values.displayName,
        termsVersion: values.termsVersion,
        termsAcceptedAt: now,
      })
      .returning();
    return user;
  }

  /** Records the terms version accepted at sign-in (MOD-05), when it is new for this account. */
  async acceptTerms(user: User, version: string, executor: Executor = this.db): Promise<User> {
    if (user.termsVersion === version) return user;
    const [updated] = await executor
      .update(users)
      .set({ termsVersion: version, termsAcceptedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    return updated;
  }

  /** Saves the whole profile (AUTH-03). The home city follows from the locality. */
  async updateProfile(userId: string, profile: ProfileUpdate): Promise<User | undefined> {
    let homeCityId: string | null = null;
    if (profile.homeLocalityId) {
      const area = await this.geo.findArea(profile.homeLocalityId, { activeOnly: true });
      if (!area) throw invalidField('homeLocalityId', 'Choose an area from the list');
      homeCityId = area.city.id;
    }
    const [user] = await this.db
      .update(users)
      .set({
        displayName: profile.displayName,
        homeLocalityId: profile.homeLocalityId,
        homeCityId,
        inCitySince: profile.inCitySince ? `${profile.inCitySince}-01` : null,
        bornHere: profile.bornHere,
      })
      .where(eq(users.id, userId))
      .returning();
    return user;
  }

  /**
   * Stores a phone the person just proved they hold (AUTH-08). `taken` when
   * another account already has it: one account per phone. `already` when this
   * account verified a phone in the meantime.
   */
  async setVerifiedPhone(
    userId: string,
    e164: string,
  ): Promise<User | 'taken' | 'already'> {
    try {
      const [user] = await this.db
        .update(users)
        .set({
          phoneEnc: this.cipher.encrypt(e164),
          phoneHash: phoneHash(this.env.AUTH_HASH_SECRET, e164),
          phoneVerifiedAt: new Date(),
        })
        .where(and(eq(users.id, userId), isNull(users.phoneVerifiedAt)))
        .returning();
      return user ?? 'already';
    } catch (error) {
      if (isUniqueViolation(error)) return 'taken';
      throw error;
    }
  }

  /** True when this is the account's verified phone. */
  hasPhone(user: User, e164: string): boolean {
    return (
      user.phoneVerifiedAt !== null &&
      user.phoneHash === phoneHash(this.env.AUTH_HASH_SECRET, e164)
    );
  }

  async toMe(user: User): Promise<MeDto> {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      roles: user.roles,
      homeArea: user.homeLocalityId ? await this.geo.findArea(user.homeLocalityId) : null,
      inCitySince: user.inCitySince ? user.inCitySince.slice(0, 7) : null,
      bornHere: user.bornHere,
      phone:
        user.phoneVerifiedAt && user.phoneEnc
          ? { masked: this.maskedPhone(user), verifiedAt: user.phoneVerifiedAt.toISOString() }
          : null,
      termsVersion: user.termsVersion,
    };
  }

  /** The owner's number, masked. A broken key must not stop sign-in, so it degrades to no digits. */
  private maskedPhone(user: User): string {
    try {
      return maskPhone(this.cipher.decrypt(user.phoneEnc ?? ''));
    } catch (error) {
      this.logger.error(
        `Phone of user ${user.id} not readable: ${error instanceof Error ? error.message : error}`,
      );
      return '+91 ••••• ••••';
    }
  }
}

/** A 400 in the same shape as the validation pipe's, for checks that need the database. */
function invalidField(path: string, message: string): BadRequestException {
  const body: ValidationErrorDto = {
    statusCode: 400,
    message: 'Some of the request values are not valid.',
    issues: [{ path, message }],
  };
  return new BadRequestException(body);
}
