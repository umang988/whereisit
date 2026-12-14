import { Body, Controller, Get, Module, Param, Post, Query, Res } from '@nestjs/common';
import {
  createRequestSchema,
  listRequestsQuerySchema,
  type RequestDto,
  type RequestPageDto,
} from '@whereisit/shared-models';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/access-tokens';
import { CurrentUser, Public } from '../auth/auth.guard';
import { CatalogModule } from '../catalog/catalog.module';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoModule } from '../geo/geo.module';
import { MediaModule } from '../media/media.module';
import { UsersModule } from '../users/users.module';
import { RequestsService } from './requests.service';

@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  /**
   * Posts a request (ASK-01): 201 with the new request, or 200 with the one
   * already posted from the same draft (`clientRef`).
   */
  @Post()
  async create(
    @CurrentUser() caller: AuthUser,
    @Body(new ZodValidationPipe(createRequestSchema)) body: z.output<typeof createRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RequestDto> {
    const { request, created } = await this.requests.create(caller.id, body);
    res.status(created ? 201 : 200);
    return request;
  }

  /** Requests in a locality, newest first. Readable without an account (AUTH-01). */
  @Public()
  @Get()
  list(
    @Query(new ZodValidationPipe(listRequestsQuerySchema))
    query: z.output<typeof listRequestsQuerySchema>,
  ): Promise<RequestPageDto> {
    return this.requests.listForLocality(query.localityId, query);
  }

  @Public()
  @Get(':id')
  get(@Param('id', new ZodValidationPipe(z.uuid())) id: string): Promise<RequestDto> {
    return this.requests.get(id);
  }
}

/** Requests (ASK-01, ASK-04). Owns the `requests` table. */
@Module({
  imports: [UsersModule, GeoModule, CatalogModule, MediaModule],
  controllers: [RequestsController],
  providers: [RequestsService],
  exports: [RequestsService],
})
export class RequestsModule {}
