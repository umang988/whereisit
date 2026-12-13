export interface ValidationIssueDto {
  path: string;
  message: string;
}

export interface ValidationErrorDto {
  statusCode: 400;
  message: string;
  issues: ValidationIssueDto[];
}
