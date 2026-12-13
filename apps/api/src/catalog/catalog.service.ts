import { Inject, Injectable } from '@nestjs/common';
import type { CategoryDto, CategoryRefDto } from '@whereisit/shared-models';
import { and, asc, eq, inArray } from 'drizzle-orm';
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

  /** An active category, which people can choose now. */
  async findActive(id: string): Promise<CategoryRefDto | null> {
    const [row] = await this.db
      .select({ id: categories.id, slug: categories.slug, name: categories.name })
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.isActive, true)))
      .limit(1);
    return row ?? null;
  }

  /** Categories by id, retired ones included, for things filed under them earlier. */
  async findRefs(ids: readonly string[]): Promise<Map<string, CategoryRefDto>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.db
      .select({ id: categories.id, slug: categories.slug, name: categories.name })
      .from(categories)
      .where(inArray(categories.id, unique));
    return new Map(rows.map((row) => [row.id, row]));
  }
}
