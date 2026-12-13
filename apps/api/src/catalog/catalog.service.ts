import { Inject, Injectable } from '@nestjs/common';
import type { CategoryDto } from '@whereisit/shared-models';
import { asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DB, type Database } from '../db/database';
import { categories } from '../db/schema';

@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Database) {}

  listActiveCategories(): Promise<CategoryDto[]> {
    const parent = alias(categories, 'parent');
    return this.db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        parentSlug: parent.slug,
        synonyms: categories.synonyms,
      })
      .from(categories)
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.name));
  }
}
