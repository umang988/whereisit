import { Body, Controller, HttpCode, Inject, Ip, Post, Req, Res } from '@nestjs/common';
import {
  appleSignInSchema,
  type AuthSessionDto,
  type EmailCodeSentDto,
  emailCodeStartSchema,
  emailCodeVerifySchema,
  googleSignInSchema,
  refreshTokenBodySchema,
  type TokenTransport,
} from '@whereisit/shared-models';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ENV, type Env } from '../config/env';
import type { AuthUser } from './access-tokens';
import { authError, authErrorCode } from './auth-errors';
import { CurrentUser, Public } from './auth.guard';
import { AuthService, type IssuedSession } from './auth.service';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './refresh-cookie';

@Controller('auth')
export class AuthController {
  private readonly secureCookies: boolean;

  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) env: Env,
  ) {
    this.secureCookies = env.NODE_ENV !== 'development';
  }

  /** Emails a sign-in code. 202 with the same body whether or not the address has an account. */
  @Public()
  @Post('email/start')
  @HttpCode(202)
  sendEmailCode(
    @Body(new ZodValidationPipe(emailCodeStartSchema)) body: z.output<typeof emailCodeStartSchema>,
    @Ip() ip: string,
  ): Promise<EmailCodeSentDto> {
    return this.auth.sendEmailCode(body.email, ip);
  }

  @Public()
  @Post('email/verify')
  @HttpCode(200)
  async verifyEmailCode(
    @Body(new ZodValidationPipe(emailCodeVerifySchema))
    body: z.output<typeof emailCodeVerifySchema>,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionDto> {
    const session = await this.auth.signInWithEmailCode(body.email, body.code, {
      ip,
      termsVersion: body.termsVersion,
    });
    return this.deliver(session, body.tokenTransport, res);
  }

  @Public()
  @Post('google')
  @HttpCode(200)
  async signInWithGoogle(
    @Body(new ZodValidationPipe(googleSignInSchema)) body: z.output<typeof googleSignInSchema>,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionDto> {
    const session = await this.auth.signInWithGoogle(body.idToken, {
      ip,
      termsVersion: body.termsVersion,
    });
    return this.deliver(session, body.tokenTransport, res);
  }

  @Public()
  @Post('apple')
  @HttpCode(200)
  async signInWithApple(
    @Body(new ZodValidationPipe(appleSignInSchema)) body: z.output<typeof appleSignInSchema>,
    @Ip() ip: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionDto> {
    const session = await this.auth.signInWithApple(body.idToken, body.nonce, body.displayName, {
      ip,
      termsVersion: body.termsVersion,
    });
    return this.deliver(session, body.tokenTransport, res);
  }

  /**
   * New access and refresh tokens. The answer goes back the way the token came:
   * in the body for a token sent in the body, as a cookie for the cookie.
   */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body(new ZodValidationPipe(refreshTokenBodySchema))
    body: z.output<typeof refreshTokenBodySchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionDto> {
    const fromBody = body?.refreshToken;
    try {
      const token = fromBody ?? readRefreshCookie(req);
      if (!token) throw authError('refresh_token_invalid');
      return this.deliver(await this.auth.refresh(token), fromBody ? 'body' : 'cookie', res);
    } catch (error) {
      // Drop a dead cookie. Not on "superseded": the browser already holds the newer one.
      const code = authErrorCode(error);
      if (!fromBody && (code === 'refresh_token_invalid' || code === 'account_suspended')) {
        clearRefreshCookie(res, this.secureCookies);
      }
      throw error;
    }
  }

  /** Signs this device out. Always succeeds, so a retry or an old token is harmless. */
  @Public()
  @Post('sign-out')
  @HttpCode(204)
  async signOut(
    @Body(new ZodValidationPipe(refreshTokenBodySchema))
    body: z.output<typeof refreshTokenBodySchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = body?.refreshToken ?? readRefreshCookie(req);
    if (token) await this.auth.signOut(token);
    clearRefreshCookie(res, this.secureCookies);
  }

  /** Signs the caller out on every device, this one included. Access tokens lapse within 15 minutes. */
  @Post('sign-out-everywhere')
  @HttpCode(204)
  async signOutEverywhere(
    @CurrentUser() caller: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.signOutEverywhere(caller.id);
    clearRefreshCookie(res, this.secureCookies);
  }

  private deliver(
    session: IssuedSession,
    transport: TokenTransport,
    res: Response,
  ): AuthSessionDto {
    const dto: AuthSessionDto = {
      accessToken: session.accessToken,
      accessTokenExpiresAt: session.accessTokenExpiresAt.toISOString(),
      refreshTokenExpiresAt: session.refreshTokenExpiresAt.toISOString(),
      isNewUser: session.isNewUser,
      user: session.user,
    };
    if (transport === 'body') return { ...dto, refreshToken: session.refreshToken };
    setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt, this.secureCookies);
    return dto;
  }
}
