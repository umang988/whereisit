import { Inject, Injectable } from '@nestjs/common';
import type { EmailCodeSentDto, MeDto } from '@whereisit/shared-models';
import { and, eq } from 'drizzle-orm';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { DB, type Database, type Executor, isUniqueViolation } from '../db/database';
import { type User, userIdentities } from '../db/schema';
import { UsersService } from '../users/users.service';
import { AccessTokens } from './access-tokens';
import { authError } from './auth-errors';
import { EmailCodes } from './email-codes';
import { IdTokenVerifier, type ProviderIdentity } from './id-tokens';
import { type IssuedRefreshToken, RefreshTokens } from './refresh-tokens';

/**
 * Limits per network address. Generous, because many people on Indian mobile
 * networks share one address (carrier NAT). The tight limits are per email
 * address (see EMAIL_CODE). Refresh has none: its tokens can't be guessed.
 */
export const AUTH_IP_LIMITS = {
  emailCodeSend: { limit: 30, windowSeconds: 3600 },
  emailCodeVerify: { limit: 60, windowSeconds: 600 },
  idTokenSignIn: { limit: 60, windowSeconds: 600 },
} satisfies Record<string, RateLimit>;

export interface IssuedSession {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  isNewUser: boolean;
  user: MeDto;
}

type SignInIdentity = ProviderIdentity & { provider: 'google' | 'apple' | 'email' };

/** About the sign-in rather than the person: where it came from, and which terms they accepted. */
export interface SignInContext {
  ip: string;
  /** The terms version the sign-in screen showed (MOD-05): continuing accepts it. */
  termsVersion: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly users: UsersService,
    private readonly emailCodes: EmailCodes,
    private readonly idTokens: IdTokenVerifier,
    private readonly refreshTokens: RefreshTokens,
    private readonly accessTokens: AccessTokens,
    private readonly limiter: RateLimiter,
  ) {}

  async sendEmailCode(email: string, ip: string): Promise<EmailCodeSentDto> {
    await this.limiter.consume(`auth:email-send:${ip}`, AUTH_IP_LIMITS.emailCodeSend);
    return this.emailCodes.send(email);
  }

  async signInWithEmailCode(
    email: string,
    code: string,
    context: SignInContext,
  ): Promise<IssuedSession> {
    await this.limiter.consume(`auth:email-verify:${context.ip}`, AUTH_IP_LIMITS.emailCodeVerify);
    await this.emailCodes.verify(email, code);
    return this.signIn(
      { provider: 'email', subject: email, email, emailVerified: true, name: null },
      context,
    );
  }

  async signInWithGoogle(idToken: string, context: SignInContext): Promise<IssuedSession> {
    await this.limiter.consume(`auth:id-token:${context.ip}`, AUTH_IP_LIMITS.idTokenSignIn);
    const identity = await this.idTokens.verifyGoogle(idToken);
    return this.signIn({ provider: 'google', ...identity }, context);
  }

  /** `displayName` is what Apple gave the app on the first sign-in; used only for a new account. */
  async signInWithApple(
    idToken: string,
    nonce: string,
    displayName: string | undefined,
    context: SignInContext,
  ): Promise<IssuedSession> {
    await this.limiter.consume(`auth:id-token:${context.ip}`, AUTH_IP_LIMITS.idTokenSignIn);
    const identity = await this.idTokens.verifyApple(idToken, nonce);
    return this.signIn(
      { provider: 'apple', ...identity, name: displayName ?? identity.name },
      context,
    );
  }

  async refresh(refreshToken: string): Promise<IssuedSession> {
    const next = await this.refreshTokens.rotate(refreshToken);
    const user = await this.users.findById(next.userId);
    if (user?.status !== 'active') {
      await this.refreshTokens.revokeFamily(next.familyId, 'account_suspended');
      throw authError(user ? 'account_suspended' : 'refresh_token_invalid');
    }
    return this.session(user, next, false);
  }

  signOut(refreshToken: string): Promise<void> {
    return this.refreshTokens.revokeFamilyOf(refreshToken, 'sign_out');
  }

  signOutEverywhere(userId: string): Promise<void> {
    return this.refreshTokens.revokeAllForUser(userId, 'sign_out_everywhere');
  }

  private async signIn(
    identity: SignInIdentity,
    { termsVersion }: SignInContext,
  ): Promise<IssuedSession> {
    const { user, isNew } = await this.findOrCreateUser(identity, termsVersion);
    if (user.status !== 'active') throw authError('account_suspended');
    return this.session(user, await this.refreshTokens.start(user.id), isNew);
  }

  private async session(
    user: User,
    refresh: IssuedRefreshToken,
    isNewUser: boolean,
  ): Promise<IssuedSession> {
    const access = await this.accessTokens.issue({ id: user.id, roles: user.roles });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
      isNewUser,
      user: await this.users.toMe(user),
    };
  }

  /**
   * One person, one account (AUTH-07): the account this identity already
   * belongs to; else the account with the same verified email, which it joins;
   * else a new account. Apple's private relay addresses match nothing, as expected.
   * The accepted terms version is recorded in the same transaction.
   */
  private async findOrCreateUser(
    identity: SignInIdentity,
    termsVersion: string,
  ): Promise<{ user: User; isNew: boolean }> {
    const attempt = () =>
      this.db.transaction(async (tx) => {
        const found = await this.linkIdentity(tx, identity, termsVersion);
        return { ...found, user: await this.users.acceptTerms(found.user, termsVersion, tx) };
      });
    try {
      return await attempt();
    } catch (error) {
      // Two first sign-ins raced (a double tap): the other one created the account.
      if (isUniqueViolation(error)) return attempt();
      throw error;
    }
  }

  private async linkIdentity(
    tx: Executor,
    identity: SignInIdentity,
    termsVersion: string,
  ): Promise<{ user: User; isNew: boolean }> {
    const [known] = await tx
      .select({ id: userIdentities.id, userId: userIdentities.userId, email: userIdentities.email })
      .from(userIdentities)
      .where(
        and(
          eq(userIdentities.provider, identity.provider),
          eq(userIdentities.providerSubject, identity.subject),
        ),
      )
      .limit(1);
    if (known) {
      if (known.email !== identity.email) {
        await tx
          .update(userIdentities)
          .set({ email: identity.email })
          .where(eq(userIdentities.id, known.id));
      }
      const user = await this.users.findById(known.userId, tx);
      if (!user) throw new Error(`Identity ${known.id} has no user`);
      return { user, isNew: false };
    }

    const verifiedEmail = identity.emailVerified ? identity.email : null;
    const existing = verifiedEmail
      ? await this.users.findByVerifiedEmail(verifiedEmail, tx)
      : undefined;
    const user =
      existing ??
      (await this.users.create(
        { email: verifiedEmail, displayName: identity.name, termsVersion },
        tx,
      ));
    await tx.insert(userIdentities).values({
      userId: user.id,
      provider: identity.provider,
      providerSubject: identity.subject,
      email: identity.email,
    });
    return { user, isNew: !existing };
  }
}
