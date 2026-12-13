import { Body, Controller, Get, Module, Put } from '@nestjs/common';
import { type MeDto, updateProfileSchema } from '@whereisit/shared-models';
import type { z } from 'zod';
import type { AuthUser } from '../auth/access-tokens';
import { authError } from '../auth/auth-errors';
import { CurrentUser } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoModule } from '../geo/geo.module';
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

  /** Saves the whole profile: name, home area and time in the city (AUTH-03). */
  @Put('profile')
  async updateProfile(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: z.output<typeof updateProfileSchema>,
  ): Promise<MeDto> {
    const user = await this.users.updateProfile(caller.id, body);
    if (!user) throw authError('access_token_invalid');
    return this.users.toMe(user);
  }
}

@Module({
  imports: [GeoModule],
  controllers: [MeController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
