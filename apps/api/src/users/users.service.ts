import { Inject, Injectable } from '@nestjs/common';
import type { MeDto } from '@whereisit/shared-models';
import { eq } from 'drizzle-orm';
import { DB, type Database, type Executor } from '../db/database';
import { type User, users } from '../db/schema';

export interface NewUser {
  /** A verified address, or null. */
  email: string | null;
  displayName: string | null;
}

/** Owns the `users` table. Other modules go through this service. */
@Injectable()
export class UsersService {
  constructor(@Inject(DB) private readonly db: Database) {}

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
    const [user] = await executor
      .insert(users)
      .values({
        email: values.email,
        emailVerifiedAt: values.email ? new Date() : null,
        displayName: values.displayName,
      })
      .returning();
    return user;
  }

  toMe(user: User): MeDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      roles: user.roles,
    };
  }
}
