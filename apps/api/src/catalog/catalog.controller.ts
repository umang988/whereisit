import { Controller, Get } from '@nestjs/common';
import type { CategoryDto } from '@whereisit/shared-models';
import { Public } from '../auth/auth.guard';
import { CatalogService } from './catalog.service';

@Public()
@Controller('categories')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(): Promise<CategoryDto[]> {
    return this.catalog.listActiveCategories();
  }
}
