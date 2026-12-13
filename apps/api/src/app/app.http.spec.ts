import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type {
  CategoryDto,
  CityDto,
  LocalityDto,
  ValidationErrorDto,
} from '@whereisit/shared-models';
import type { AddressInfo } from 'node:net';
import { inject } from 'vitest';
import { validateEnv } from '../config/env';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

describe('API over HTTP', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const env = validateEnv({
      NODE_ENV: 'test',
      DATABASE_URL: inject('databaseUrl'),
      DB_POOL_MAX: '1',
    });
    app = await NestFactory.create(AppModule.forRoot(env), { logger: false });
    configureApp(app, env);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api`;
  });

  afterAll(() => app.close());

  const get = (path: string) => fetch(`${baseUrl}${path}`);

  it('reports health with security headers', async () => {
    const res = await get('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', database: 'up' });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('lists cities, localities and categories', async () => {
    const cities = (await (await get('/cities')).json()) as CityDto[];
    expect(cities.map((c) => c.slug)).toEqual(['pune']);

    const localities = (await (await get('/cities/pune/localities')).json()) as LocalityDto[];
    expect(localities).toHaveLength(10);
    expect(localities[0]).toEqual({
      id: expect.any(String),
      slug: 'aundh',
      name: 'Aundh',
      citySlug: 'pune',
      centroid: { lat: expect.any(Number), lng: expect.any(Number) },
    });

    const categories = (await (await get('/categories')).json()) as CategoryDto[];
    expect(categories.length).toBeGreaterThan(10);
  });

  it('resolves a location to a locality', async () => {
    const res = await get('/localities/resolve?lat=18.5679&lng=73.9143');
    expect(res.status).toBe(200);
    expect(((await res.json()) as LocalityDto).slug).toBe('viman-nagar');
  });

  it('answers 404 when no locality covers the location', async () => {
    const res = await get('/localities/resolve?lat=0&lng=0');
    expect(res.status).toBe(404);
  });

  it('answers 400 with readable issues for bad input', async () => {
    const res = await get('/localities/resolve?lat=north&lng=73.9');
    expect(res.status).toBe(400);
    const body = (await res.json()) as ValidationErrorDto;
    expect(body.issues.map((i) => i.path)).toEqual(['lat']);

    expect((await get('/cities/Not%20A%20Slug/localities')).status).toBe(400);
    expect((await get('/cities/atlantis/localities')).status).toBe(404);
  });
});
