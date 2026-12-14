import { inject, Injectable, signal } from '@angular/core';
import type { CategoryRefDto } from '@whereisit/shared-models';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';

export const FEED_CATEGORIES_KEY = 'wi.feedCategories.v1';

/** A category chosen for the feed, with its name for the filter button. */
export type FeedCategory = Pick<CategoryRefDto, 'id' | 'name'>;

/**
 * "Categories I know" for the feed (FEED-01), kept on the device. Empty means
 * every category. Moves to the account with helper preferences (S08).
 */
@Injectable({ providedIn: 'root' })
export class FeedCategories {
  private readonly storage = inject(KEY_VALUE_STORAGE);
  private readonly chosen = signal<readonly FeedCategory[]>([]);
  private changed = false;
  private readonly restored = this.restore();

  readonly selected = this.chosen.asReadonly();

  /** Resolves once the saved choice has been read from the device. */
  ready(): Promise<void> {
    return this.restored;
  }

  async set(categories: readonly FeedCategory[]): Promise<void> {
    this.changed = true;
    this.chosen.set(categories);
    await (categories.length > 0
      ? this.storage.set(FEED_CATEGORIES_KEY, JSON.stringify(categories))
      : this.storage.remove(FEED_CATEGORIES_KEY));
  }

  private async restore(): Promise<void> {
    try {
      const saved = await this.storage.get(FEED_CATEGORIES_KEY);
      const value: unknown = saved ? JSON.parse(saved) : [];
      // A choice made while reading wins over the saved one.
      if (!this.changed && Array.isArray(value)) this.chosen.set(value.filter(isFeedCategory));
    } catch {
      // Unreadable: every category, until they choose again.
    }
  }
}

function isFeedCategory(value: unknown): value is FeedCategory {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string';
}
