import { Body, Controller, Delete, Get, Module, Param, Post, Put, Res } from '@nestjs/common';
import {
  createSuggestionSchema,
  type PlaceQuoteDto,
  type SuggestionDto,
  type SuggestionVoteDto,
} from '@whereisit/shared-models';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth/access-tokens';
import { CurrentUser, Public, VerifiedPhone, Viewer } from '../auth/auth.guard';
import { type RateLimit, RateLimiter } from '../common/rate-limit';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GeoModule } from '../geo/geo.module';
import { PlacesModule } from '../places/places.module';
import { RequestsModule } from '../requests/requests.module';
import { UsersModule } from '../users/users.module';
import { SuggestionsService } from './suggestions.service';

/** Per account: generous for someone reading a long list, tight for a script. */
export const VOTE_LIMIT: RateLimit = { limit: 120, windowSeconds: 600 };

const uuid = new ZodValidationPipe(z.uuid());

@Controller()
export class SuggestionsController {
  constructor(
    private readonly suggestions: SuggestionsService,
    private readonly limiter: RateLimiter,
  ) {}

  /**
   * A request's suggestions, best first, with trust lines (REP-02). Readable
   * without an account; a signed-in viewer also learns which they marked helpful.
   */
  @Public()
  @Get('requests/:id/suggestions')
  list(@Param('id', uuid) requestId: string, @Viewer() viewer: AuthUser | null): Promise<SuggestionDto[]> {
    return this.suggestions.listForRequest(requestId, viewer?.id ?? null);
  }

  /**
   * Suggests a place or gives advice (ANS-01..03): 201 with the suggestion,
   * or 200 with the one already posted from the same draft (`clientRef`).
   */
  @VerifiedPhone()
  @Post('requests/:id/suggestions')
  async create(
    @CurrentUser() caller: AuthUser,
    @Param('id', uuid) requestId: string,
    @Body(new ZodValidationPipe(createSuggestionSchema)) body: z.output<typeof createSuggestionSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SuggestionDto> {
    const { suggestion, created } = await this.suggestions.create(caller.id, requestId, body);
    res.status(created ? 201 : 200);
    return suggestion;
  }

  /** Marks a suggestion helpful (ANS-04). Doing it again changes nothing. */
  @VerifiedPhone()
  @Put('suggestions/:id/vote')
  async markHelpful(@CurrentUser() caller: AuthUser, @Param('id', uuid) id: string): Promise<SuggestionVoteDto> {
    await this.limiter.consume(`votes:${caller.id}`, VOTE_LIMIT);
    return this.suggestions.setHelpful(caller.id, id, true);
  }

  /** Takes back "helpful". */
  @VerifiedPhone()
  @Delete('suggestions/:id/vote')
  async unmarkHelpful(@CurrentUser() caller: AuthUser, @Param('id', uuid) id: string): Promise<SuggestionVoteDto> {
    await this.limiter.consume(`votes:${caller.id}`, VOTE_LIMIT);
    return this.suggestions.setHelpful(caller.id, id, false);
  }

  /** "What locals say" on a place page (PLACE-02). */
  @Public()
  @Get('places/:id/suggestions')
  forPlace(@Param('id', uuid) placeId: string): Promise<PlaceQuoteDto[]> {
    return this.suggestions.quotesForPlace(placeId);
  }
}

/** Suggestions and helpful votes (ANS-01..04, REP-02). Owns `suggestions` and `suggestion_votes`. */
@Module({
  imports: [UsersModule, RequestsModule, PlacesModule, GeoModule],
  controllers: [SuggestionsController],
  providers: [SuggestionsService],
})
export class SuggestionsModule {}
