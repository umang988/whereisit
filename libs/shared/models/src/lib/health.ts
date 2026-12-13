export interface HealthDto {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}
