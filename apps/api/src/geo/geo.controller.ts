import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import {
  type CityDto,
  type LatLngQuery,
  latLngQuerySchema,
  type LocalityDto,
  slugSchema,
} from '@whereisit/shared-models';
import { Public } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoService } from './geo.service';

@Public()
@Controller()
export class GeoController {
  constructor(private readonly geo: GeoService) {}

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
}
