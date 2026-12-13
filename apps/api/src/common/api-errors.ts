import { BadRequestException, HttpException } from '@nestjs/common';
import type { ApiErrorDto, ValidationErrorDto, ValidationIssueDto } from '@whereisit/shared-models';

/** An HTTP error whose body carries a machine-readable `code` the app can act on. */
export function apiError(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
): HttpException {
  const body: ApiErrorDto = { statusCode: status, code, message, ...extra };
  return new HttpException(body, status);
}

/**
 * A 400 in the validation pipe's shape, for checks that need the database.
 * With a `code` when the app should treat it differently from a typo.
 */
export function invalidFields(issues: ValidationIssueDto[], code?: string): BadRequestException {
  const body: ValidationErrorDto & { code?: string } = {
    statusCode: 400,
    message: 'Some of the request values are not valid.',
    issues,
    ...(code ? { code } : {}),
  };
  return new BadRequestException(body);
}

export function invalidField(path: string, message: string): BadRequestException {
  return invalidFields([{ path, message }]);
}
