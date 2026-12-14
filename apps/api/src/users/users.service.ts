import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MeDto, PersonDto, updateProfileSchema } from '@whereisit/shared-models';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { phoneHash } from '../auth/hashing';
import { invalidField } from '../common/api-errors';
import { FieldCipher } from '../common/field-cipher';
import { maskPhone } from '../common/phone';
import { ENV, type Env } from '../config/env';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type User, users } from '../db/schema';
import { GeoService } from '../geo/geo.service';
import { MediaService } from '../media/media.service';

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
    private readonly media: MediaService,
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

  /**
   * Sets the profile photo (AUTH-03) to an uploaded, completed image. The
   * previous photo is unpublished. Undefined when the account doesn't exist.
   */
  async setPhoto(userId: string, mediaId: string): Promise<User | undefined> {
    const user = await this.findById(userId);
    if (!user || user.photoMediaId === mediaId) return user;
    const attached = await this.media.attach(mediaId, userId, 'avatar');
    if (!attached) throw invalidField('mediaId', 'Upload the photo again');
    const [updated] = await this.db
      .update(users)
      .set({ photoMediaId: mediaId })
      .where(eq(users.id, userId))
      .returning();
    if (user.photoMediaId) await this.media.discard(user.photoMediaId);
    return updated;
  }

  /** Removes the profile photo and unpublishes it. */
  async removePhoto(userId: string): Promise<User | undefined> {
    const user = await this.findById(userId);
    if (!user?.photoMediaId) return user;
    const [updated] = await this.db
      .update(users)
      .set({ photoMediaId: null })
      .where(eq(users.id, userId))
      .returning();
    await this.media.discard(user.photoMediaId);
    return updated;
  }

  /**
   * People as others see them, by id: name, photo and time in their home
   * city (PersonDto). Never their locality, email or phone.
   */
  async people(ids: readonly string[]): Promise<Map<string, PersonDto>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select({
        id: users.id,
        displayName: users.displayName,
        photoMediaId: users.photoMediaId,
        homeCityId: users.homeCityId,
        inCitySince: users.inCitySince,
        bornHere: users.bornHere,
      })
      .from(users)
      .where(inArray(users.id, unique));
    const cityNames = await this.geo.cityNames(rows.flatMap((r) => r.homeCityId ?? []));
    const photos = await this.media.findReady(rows.flatMap((r) => r.photoMediaId ?? []));
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          displayName: row.displayName,
          photoUrl: (row.photoMediaId && photos.get(row.photoMediaId)?.url) || null,
          homeCity: (row.homeCityId && cityNames.get(row.homeCityId)) || null,
          inCitySince: row.inCitySince ? row.inCitySince.slice(0, 7) : null,
          bornHere: row.bornHere,
        },
      ]),
    );
  }

  /**
   * Home localities by person, for distance bands (REP-02). Only for working
   * out a band in the API: never sent to clients.
   */
  async homeLocalities(ids: readonly string[]): Promise<Map<string, string | null>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select({ id: users.id, homeLocalityId: users.homeLocalityId })
      .from(users)
      .where(inArray(users.id, unique));
    return new Map(rows.map((row) => [row.id, row.homeLocalityId]));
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
      photoUrl: user.photoMediaId
        ? ((await this.media.findReady([user.photoMediaId])).get(user.photoMediaId)?.url ?? null)
        : null,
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
