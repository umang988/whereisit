import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@whereisit/shared-models';
import type { Request } from 'express';
import { UsersService } from '../users/users.service';
import { AccessTokens, type AuthUser } from './access-tokens';
import { authError } from './auth-errors';

const IS_PUBLIC = 'auth:isPublic';
const REQUIRED_ROLES = 'auth:roles';
const NEEDS_PHONE = 'auth:verifiedPhone';

/** Opens a controller or route to everyone. Everything else needs a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Allows only callers with at least one of these roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(REQUIRED_ROLES, roles);

/**
 * Allows only callers whose account has a verified phone (AUTH-08), answering
 * 403 `phone_required` otherwise: suggesting, voting, confirming, adding places.
 * Checked against the database, so it holds the moment the phone is verified.
 */
export const VerifiedPhone = () => SetMetadata(NEEDS_PHONE, true);

type AuthenticatedRequest = Request & { user?: AuthUser };

/** The caller on a route that isn't `@Public()`. */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (!user) throw new Error('@CurrentUser() used on a public route');
  return user;
});

/**
 * On a `@Public()` route, the caller if they sent a valid access token, else
 * null. For answers that differ a little for the viewer, such as which
 * suggestions they marked helpful. An expired token reads as no account.
 */
export const Viewer = createParamDecorator(
  (_: unknown, context: ExecutionContext): AuthUser | null =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user ?? null,
);

/**
 * Global guard: every route needs `Authorization: Bearer <access token>` unless
 * marked `@Public()`, so a forgotten decorator locks a route rather than opening it.
 * On public routes a valid token still identifies the caller (`@Viewer()`).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokens,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const user = scheme === 'Bearer' && token ? await this.tokens.verify(token) : null;

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      if (user) request.user = user;
      return true;
    }
    if (!user) throw authError('access_token_invalid');
    request.user = user;

    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      REQUIRED_ROLES,
      targets,
    );
    if (required?.length && !required.some((role) => user.roles.includes(role))) {
      throw authError('forbidden');
    }

    if (this.reflector.getAllAndOverride<boolean>(NEEDS_PHONE, targets)) {
      const account = await this.users.findById(user.id);
      if (!account?.phoneVerifiedAt) throw authError('phone_required');
    }
    return true;
  }
}
