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
import { AccessTokens } from './access-tokens';
import { AuthGuard, Public, Roles } from './auth.guard';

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
const guard = new AuthGuard(new Reflector(), tokens);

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

async function bearer(roles: UserRole[] = ['user']) {
  const { token } = await tokens.issue({ id: 'user-1', roles });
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
});
