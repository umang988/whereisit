import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { EmailModule } from '../email/email';
import { UsersModule } from '../users/users.module';
import { AccessTokens } from './access-tokens';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { EmailCodes } from './email-codes';
import { ID_TOKEN_KEYS, IdTokenVerifier, remoteIdTokenKeys } from './id-tokens';
import { RefreshTokens } from './refresh-tokens';

/** Sign-in, sessions and the global auth guard. Owns user_identities, auth_sessions and otp_challenges. */
@Module({
  imports: [UsersModule, EmailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokens,
    EmailCodes,
    RefreshTokens,
    IdTokenVerifier,
    { provide: ID_TOKEN_KEYS, useFactory: remoteIdTokenKeys },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
