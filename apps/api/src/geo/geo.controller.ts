import { Controller, Get, Ip, NotFoundException, Param, Query } from '@nestjs/common';
import {
  type CityDto,
  type GeoSearchQuery,
  geoSearchQuerySchema,
  type GeoSearchResultDto,
  type LatLngQuery,
  latLngQuerySchema,
  type LocalityDto,
  slugSchema,
} from '@whereisit/shared-models';
import { Public } from '../auth/auth.guard';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Geocoder } from './geocoder';
import { GeoService } from './geo.service';

/** Per network address: plenty for typing and retyping an address, little for scraping. */
export const GEO_SEARCH_LIMIT: RateLimit = { limit: 60, windowSeconds: 60 };

@Public()
@Controller()
export class GeoController {
  constructor(
    private readonly geo: GeoService,
    private readonly geocoder: Geocoder,
    private readonly limiter: RateLimiter,
  ) {}

  @Get('cities')
  listCities(): Promise<CityDto[]> {
    return this.geo.listLaunchedCities();
  }

  @Get('cities/:citySlug/localities')
  listLocalities(
    @Param('citySlug', new ZodValidationPipe(slugSchema)) citySlug: string,
  ): Promise<LocalityDto[]> {
    return this.geo.listLocalities(citySlug);
  }

  /** Maps a device location to a locality. The coordinates are used for this lookup only and never stored. */
  @Get('localities/resolve')
  async resolveLocality(
    @Query(new ZodValidationPipe(latLngQuerySchema)) query: LatLngQuery,
  ): Promise<LocalityDto> {
    const locality = await this.geo.resolveLocality(query);
    if (!locality) {
      throw new NotFoundException("We don't cover this area yet. Pick a locality from the list.");
    }
    return locality;
  }

  /** Finds a spot on the map from words, to move the map there (PLACE-01). */
  @Get('geo/search')
  async search(
    @Query(new ZodValidationPipe(geoSearchQuerySchema)) query: GeoSearchQuery,
    @Ip() ip: string,
  ): Promise<GeoSearchResultDto[]> {
    await this.limiter.consume(`geo:search:${ip}`, GEO_SEARCH_LIMIT);
    const city = await this.geo.findLaunchedCity(query.citySlug);
    if (!city) throw new NotFoundException(`We're not in a city called "${query.citySlug}" yet.`);
    return this.geocoder.search(query.q, city);
  }
}
