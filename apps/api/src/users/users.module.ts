import { Controller, Get, Module } from '@nestjs/common';
import type { MeDto } from '@whereisit/shared-models';
import type { AuthUser } from '../auth/access-tokens';
import { authError } from '../auth/auth-errors';
import { CurrentUser } from '../auth/auth.guard';
import { UsersService } from './users.service';

@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  /** The signed-in person. */
  @Get()
  async me(@CurrentUser() caller: AuthUser): Promise<MeDto> {
    const user = await this.users.findById(caller.id);
    // The account can disappear while an access token is still valid.
    if (!user) throw authError('access_token_invalid');
    return this.users.toMe(user);
  }
}

@Module({ controllers: [MeController], providers: [UsersService], exports: [UsersService] })
export class UsersModule {}
