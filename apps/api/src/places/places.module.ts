import { Body, Controller, Get, Ip, Module, Param, Post, Query, Res } from '@nestjs/common';
import {
  createPlaceSchema,
  listPlacesQuerySchema,
  type NearbyPlaceDto,
  type PlaceDto,
  type PlacePageDto,
  searchPlacesQuerySchema,
  type SimilarPlaceDto,
  type SimilarPlacesQuery,
  similarPlacesQuerySchema,
} from '@whereisit/shared-models';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/access-tokens';
import { CurrentUser, Public, VerifiedPhone } from '../auth/auth.guard';
import { CatalogModule } from '../catalog/catalog.module';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoModule } from '../geo/geo.module';
import { MediaModule } from '../media/media.module';
import { PlacesService } from './places.service';

/** Per network address: the app checks once the name and pin settle, not on every key. */
export const SIMILAR_PLACES_LIMIT: RateLimit = { limit: 60, windowSeconds: 60 };

/** Per network address. The app waits for a pause in typing before searching. */
export const PLACE_SEARCH_LIMIT: RateLimit = { limit: 120, windowSeconds: 60 };

@Controller('places')
export class PlacesController {
  constructor(
    private readonly places: PlacesService,
    private readonly limiter: RateLimiter,
  ) {}

  /**
   * Adds a place that isn't listed (PLACE-01): 201 with the new place, 200
   * with the one already added from the same form (`clientRef`), or 409
   * `possible_duplicate` with similar places nearby (PLACE-03). Needs a
   * verified phone, like suggesting.
   */
  @VerifiedPhone()
  @Post()
  async create(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(createPlaceSchema)) body: z.output<typeof createPlaceSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PlaceDto> {
    const { place, created } = await this.places.create(caller.id, body);
    res.status(created ? 201 : 200);
    return place;
  }

  /** Active places in a locality, newest first. Readable without an account (AUTH-01). */
  @Public()
  @Get()
  list(
    @Query(new ZodValidationPipe(listPlacesQuerySchema)) query: z.output<typeof listPlacesQuerySchema>,
  ): Promise<PlacePageDto> {
    return this.places.listForLocality(query.localityId, query);
  }

  /**
   * Places within 100 m with a similar name, so the form can ask "Is it the
   * same place?" before anyone signs in. Places are public, so this tells nothing new.
   */
  @Public()
  @Get('similar')
  async similar(
    @Query(new ZodValidationPipe(similarPlacesQuerySchema)) query: SimilarPlacesQuery,
    @Ip() ip: string,
  ): Promise<SimilarPlaceDto[]> {
    await this.limiter.consume(`places:similar:${ip}`, SIMILAR_PLACES_LIMIT);
    return this.places.similar(query.name, query);
  }

  /**
   * Places near a point by name, or the nearest in a category: for picking a
   * place to suggest. Readable without an account, like every place.
   */
  @Public()
  @Get('search')
  async search(
    @Query(new ZodValidationPipe(searchPlacesQuerySchema))
    query: z.output<typeof searchPlacesQuerySchema>,
    @Ip() ip: string,
  ): Promise<NearbyPlaceDto[]> {
    await this.limiter.consume(`places:search:${ip}`, PLACE_SEARCH_LIMIT);
    return this.places.search(query, query);
  }

  @Public()
  @Get(':id')
  get(@Param('id', new ZodValidationPipe(z.uuid())) id: string): Promise<PlaceDto> {
    return this.places.get(id);
  }
}

/** Places (PLACE-01..03). Owns the `places` table. */
@Module({
  imports: [GeoModule, CatalogModule, MediaModule],
  controllers: [PlacesController],
  providers: [PlacesService],
  exports: [PlacesService],
})
export class PlacesModule {}
