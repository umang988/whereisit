import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthErrorCode, AuthErrorDto } from '@whereisit/shared-models';

const STATUS: Record<AuthErrorCode, number> = {
  code_wrong: 400,
  code_expired: 400,
  code_attempts_used: 400,
  id_token_invalid: 401,
  access_token_invalid: 401,
  refresh_token_invalid: 401,
  refresh_token_superseded: 401,
  account_suspended: 403,
  forbidden: 403,
  provider_not_configured: 503,
  email_not_sent: 503,
  phone_taken: 409,
  phone_already_verified: 409,
  whatsapp_not_sent: 503,
  phone_required: 403,
};

const MESSAGE: Record<AuthErrorCode, string> = {
  code_wrong: "That code isn't right.",
  code_expired: 'This code has expired. Ask for a new one.',
  code_attempts_used: 'Too many wrong tries. Ask for a new code.',
  id_token_invalid: "We couldn't confirm that sign-in. Try again.",
  access_token_invalid: 'Sign in to continue.',
  refresh_token_invalid: 'You have been signed out. Sign in again.',
  refresh_token_superseded: 'This session was just refreshed. Try again.',
  account_suspended: 'This account is suspended. Contact support if you think this is a mistake.',
  forbidden: "You don't have access to this.",
  provider_not_configured: "This sign-in option isn't available right now.",
  email_not_sent: "We couldn't send the email. Try again in a minute.",
  phone_taken: 'This number is already verified on another account. Contact support for help.',
  phone_already_verified: 'Your account already has a verified phone.',
  whatsapp_not_sent: "We couldn't send the WhatsApp message. Try again in a minute.",
  phone_required: 'Verify your phone first.',
};

/** An HTTP error whose body carries an `AuthErrorCode` the app can act on. */
export function authError(
  code: AuthErrorCode,
  extra: Pick<AuthErrorDto, 'attemptsLeft'> = {},
): HttpException {
  const body: AuthErrorDto = { statusCode: STATUS[code], code, message: MESSAGE[code], ...extra };
  switch (STATUS[code]) {
    case 400:
      return new BadRequestException(body);
    case 401:
      return new UnauthorizedException(body);
    case 403:
      return new ForbiddenException(body);
    case 409:
      return new ConflictException(body);
    default:
      return new ServiceUnavailableException(body);
  }
}

/** The `AuthErrorCode` of an error thrown by `authError`, if it is one. */
export function authErrorCode(error: unknown): AuthErrorCode | undefined {
  if (!(error instanceof HttpException)) return undefined;
  const body = error.getResponse();
  return typeof body === 'object' && body !== null && 'code' in body
    ? (body.code as AuthErrorCode)
    : undefined;
}
