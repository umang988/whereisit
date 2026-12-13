import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ValidationErrorDto } from '@whereisit/shared-models';
import type { z } from 'zod';

/** Validates and converts a request value with a Zod schema; 400 with readable issues on failure. */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const body: ValidationErrorDto = {
        statusCode: 400,
        message: 'Some of the request values are not valid.',
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      };
      throw new BadRequestException(body);
    }
    return result.data;
  }
}
