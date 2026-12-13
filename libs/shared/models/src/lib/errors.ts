export interface ValidationIssueDto {
  path: string;
  message: string;
}

export interface ValidationErrorDto {
  statusCode: 400;
  message: string;
  issues: ValidationIssueDto[];
}

/** Error body with a machine-readable `code` the client can act on. */
export interface ApiErrorDto {
  statusCode: number;
  message: string;
  code: string;
}

/** 429 body. The `Retry-After` header carries the same number. */
export interface RateLimitedErrorDto extends ApiErrorDto {
  statusCode: 429;
  code: 'rate_limited';
  retryAfterSeconds: number;
}
