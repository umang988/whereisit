import { Module } from '@nestjs/common';
import { GeoController } from './geo.controller';
import { GeoService } from './geo.service';
import { Geocoder, LocalityGeocoder } from './geocoder';

@Module({
  controllers: [GeoController],
  // The maps provider's geocoder replaces LocalityGeocoder once it is chosen (ADR-008).
  providers: [GeoService, { provide: Geocoder, useClass: LocalityGeocoder }],
  exports: [GeoService],
})
export class GeoModule {}
