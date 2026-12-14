import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { type FeedPageDto, feedQuerySchema } from '@whereisit/shared-models';
import type { z } from 'zod';
import { Public } from '../auth/auth.guard';
import { invalidField } from '../common/api-errors';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoModule } from '../geo/geo.module';
import { GeoService } from '../geo/geo.service';
import { RequestsModule } from '../requests/requests.module';
import { RequestsService } from '../requests/requests.service';

export type FeedQuery = z.output<typeof feedQuerySchema>;

/**
 * "Can you help?" (FEED-01). Owns no tables: it asks the requests module for
 * open requests near the area being browsed. Sponsored slots join here in R2
 * (FEED-05), as a separate list, never mixed into the community ranking.
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly geo: GeoService,
    private readonly requests: RequestsService,
  ) {}

  async list(query: FeedQuery): Promise<FeedPageDto> {
    // A retired area still works for someone who had it saved.
    const area = await this.geo.findArea(query.localityId);
    if (!area) throw invalidField('localityId', 'Choose an area from the list');
    return this.requests.nearby({
      from: area.locality.centroid,
      radiusMeters: query.radiusKm * 1000,
      categoryIds: query.categoryIds,
      cursor: query.cursor,
      limit: query.limit,
    });
  }
}

@Controller('feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  /** Readable without an account (AUTH-01). */
  @Public()
  @Get()
  list(@Query(new ZodValidationPipe(feedQuerySchema)) query: FeedQuery): Promise<FeedPageDto> {
    return this.feed.list(query);
  }
}

@Module({
  imports: [GeoModule, RequestsModule],
  controllers: [FeedController],
  providers: [FeedService],
})
export class FeedModule {}
