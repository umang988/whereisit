import { type DynamicModule, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { RateLimitModule } from '../common/rate-limit';
import { ConfigModule } from '../config/config.module';
import type { Env } from '../config/env';
import { DatabaseModule } from '../db/database.module';
import { FeedModule } from '../feed/feed.module';
import { GeoModule } from '../geo/geo.module';
import { HealthModule } from '../health/health.module';
import { MediaModule } from '../media/media.module';
import { PlacesModule } from '../places/places.module';
import { RequestsModule } from '../requests/requests.module';
import { SuggestionsModule } from '../suggestions/suggestions.module';
import { UsersModule } from '../users/users.module';

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env),
        DatabaseModule,
        RateLimitModule,
        AuthModule,
        UsersModule,
        HealthModule,
        GeoModule,
        CatalogModule,
        MediaModule,
        RequestsModule,
        PlacesModule,
        SuggestionsModule,
        FeedModule,
      ],
    };
  }
}
