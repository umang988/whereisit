import {
  Controller,
  type ExecutionContext,
  ForbiddenException,
  Get,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@whereisit/shared-models';
import { validateEnv } from '../config/env';
import type { UsersService } from '../users/users.service';
import { AccessTokens } from './access-tokens';
import { authErrorCode } from './auth-errors';
import { AuthGuard, Public, Roles, VerifiedPhone } from './auth.guard';

@Controller()
class ExampleController {
  @Get() private() {
    return 'ok';
  }
  @Public() @Get() open() {
    return 'ok';
  }
  @Roles('moderator', 'admin') @Get() moderate() {
    return 'ok';
  }
  @VerifiedPhone() @Get() addPlace() {
    return 'ok';
  }
}

@Public()
@Controller()
class OpenController {
  @Get() anything() {
    return 'ok';
  }
}

const env = validateEnv({ DATABASE_URL: 'postgres://u:p@localhost/db' });
const tokens = new AccessTokens(env);
/** Accounts with a verified phone, by id. */
const verified = new Set<string>();
const users = {
  findById: async (id: string) => ({ id, phoneVerifiedAt: verified.has(id) ? new Date() : null }),
} as unknown as UsersService;
const guard = new AuthGuard(new Reflector(), tokens, users);

function context(controller: object, handler: string, authorization?: string) {
  const request: { headers: Record<string, string>; user?: unknown } = {
    headers: authorization ? { authorization } : {},
  };
  const ctx = {
    getHandler: () => (controller.constructor.prototype as Record<string, unknown>)[handler],
    getClass: () => controller.constructor,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

async function bearer(roles: UserRole[] = ['user'], id = 'user-1') {
  const { token } = await tokens.issue({ id, roles });
  return `Bearer ${token}`;
}

describe('AuthGuard', () => {
  it('lets anyone through to public routes and controllers', async () => {
    await expect(guard.canActivate(context(new ExampleController(), 'open').ctx)).resolves.toBe(
      true,
    );
    await expect(guard.canActivate(context(new OpenController(), 'anything').ctx)).resolves.toBe(
      true,
    );
  });

  it('identifies the viewer on public routes when the token is good, and ignores a bad one', async () => {
    const signedIn = context(new ExampleController(), 'open', await bearer(['user'], 'viewer-1'));
    await expect(guard.canActivate(signedIn.ctx)).resolves.toBe(true);
    expect(signedIn.request.user).toEqual({ id: 'viewer-1', roles: ['user'] });

    const badToken = context(new ExampleController(), 'open', 'Bearer not-a-token');
    await expect(guard.canActivate(badToken.ctx)).resolves.toBe(true);
    expect(badToken.request.user).toBeUndefined();
  });

  it('needs a token everywhere else', async () => {
    await expect(
      guard.canActivate(context(new ExampleController(), 'private').ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const wrongScheme = context(new ExampleController(), 'private', 'Basic abc');
    await expect(guard.canActivate(wrongScheme.ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the caller for a valid token', async () => {
    const { ctx, request } = context(new ExampleController(), 'private', await bearer());
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'user-1', roles: ['user'] });
  });

  it('checks roles', async () => {
    const plain = context(new ExampleController(), 'moderate', await bearer(['user']));
    await expect(guard.canActivate(plain.ctx)).rejects.toBeInstanceOf(ForbiddenException);

    const moderator = context(
      new ExampleController(),
      'moderate',
      await bearer(['user', 'moderator']),
    );
    await expect(guard.canActivate(moderator.ctx)).resolves.toBe(true);
  });

  it('asks for a verified phone where a route needs one, checked in the database', async () => {
    const unverified = context(new ExampleController(), 'addPlace', await bearer(['user'], 'user-2'));
    const refused = await guard.canActivate(unverified.ctx).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ForbiddenException);
    expect(authErrorCode(refused)).toBe('phone_required');

    verified.add('user-2');
    const again = context(new ExampleController(), 'addPlace', await bearer(['user'], 'user-2'));
    await expect(guard.canActivate(again.ctx)).resolves.toBe(true);
  });

  it("doesn't look up the phone where no route asks for it", async () => {
    const { ctx } = context(new ExampleController(), 'private', await bearer(['user'], 'user-3'));
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
