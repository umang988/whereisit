import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInfiniteScroll } from '@ionic/angular/ion-infinite-scroll';
import { IonInfiniteScrollContent } from '@ionic/angular/ion-infinite-scroll-content';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonThumbnail } from '@ionic/angular/ion-thumbnail';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { FeedApi } from '@whereisit/api-client';
import { FEED_RADIUS_KM_DEFAULT, type FeedItemDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AreaButton } from '../area/area-button';
import { AreaStore } from '../area/area-store';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { commonErrorMessage } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';
import { type FeedCategory, FeedCategories } from './feed-categories';

/** "Show requests farther away" widens the feed to this. */
export const WIDER_RADIUS_KM = 15;

/** What a feed was loaded for; one loaded for anything else doesn't count. */
interface FeedFilter {
  localityId: string;
  radiusKm: number;
  categoryIds: readonly string[];
}

interface Feed extends FeedFilter {
  items: FeedItemDto[];
  nextCursor: string | null;
}

/**
 * "Can you help?" (FEED-01): open requests near the area being browsed,
 * unanswered first, then newest. Narrowed to the categories someone knows,
 * and widened when there's nothing nearby.
 */
@Component({
  selector: 'wi-home-page',
  imports: [
    AreaButton,
    EmptyState,
    ErrorState,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonItem,
    IonLabel,
    IonList,
    IonRefresher,
    IonRefresherContent,
    IonThumbnail,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly m = inject(MESSAGES);
  private readonly area = inject(AreaStore).area;
  private readonly feedApi = inject(FeedApi);
  private readonly categories = inject(FeedCategories);
  private readonly session = inject(Session);
  private readonly modals = inject(ModalController);
  private readonly nav = inject(NavController);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastController);

  private readonly feed = signal<Feed | null>(null);
  private readonly failure = signal<{ filter: FeedFilter; error: unknown } | null>(null);
  /** Back to nearby when the area changes. */
  private readonly radius = signal<{ localityId: string; km: number } | null>(null);
  private loads = 0;
  private entered = false;

  protected readonly filter = computed<FeedFilter | null>(() => {
    const localityId = this.area()?.locality.id;
    if (!localityId) return null;
    const radius = this.radius();
    return {
      localityId,
      radiusKm: radius?.localityId === localityId ? radius.km : FEED_RADIUS_KM_DEFAULT,
      categoryIds: this.categories.selected().map((c) => c.id),
    };
  });

  /** The feed for what's shown now; one for an area or filter just left doesn't count. */
  protected readonly current = computed(() => {
    const feed = this.feed();
    return feed && sameFilter(feed, this.filter()) ? feed : null;
  });

  protected readonly view = computed(() => {
    const feed = this.current();
    if (feed) return feed.items.length > 0 ? 'list' : 'empty';
    const failure = this.failure();
    return failure && sameFilter(failure.filter, this.filter()) ? 'error' : 'loading';
  });

  protected readonly error = computed(() => this.failure()?.error);
  protected readonly areaName = computed(() => this.area()?.locality.name ?? '');
  protected readonly filtered = computed(() => this.categories.selected().length > 0);
  protected readonly canWiden = computed(() => (this.filter()?.radiusKm ?? 0) < WIDER_RADIUS_KM);
  protected readonly me = computed(() => this.session.user()?.id ?? null);

  /** "All categories", or "Tailoring and 2 more". */
  protected readonly categorySummary = computed(() => {
    const [first, ...rest] = this.categories.selected();
    return first ? this.m.home.categoriesSome(first.name, rest.length) : this.m.home.categoriesAll;
  });

  constructor() {
    effect(() => {
      const filter = this.filter();
      if (filter) untracked(() => void this.load(filter));
    });
  }

  /** Back on Home, for example after suggesting: show what's new. */
  ionViewWillEnter(): void {
    if (this.entered) void this.reload();
    this.entered = true;
  }

  /** "Baner" for a request in the area being browsed, else "Aundh · 2.2 km". */
  protected where(item: FeedItemDto): string {
    const locality = item.area.locality;
    return locality.id === this.area()?.locality.id
      ? locality.name
      : this.m.home.away(locality.name, item.distanceMeters);
  }

  protected async refresh(event: Event): Promise<void> {
    const failed = !(await this.reload());
    await (event.target as HTMLIonRefresherElement).complete();
    if (failed && this.current()) await this.toast(commonErrorMessage(this.error(), this.m));
  }

  protected async loadMore(event: Event): Promise<void> {
    const feed = this.current();
    try {
      if (!feed?.nextCursor) return;
      const { localityId, radiusKm, categoryIds } = feed;
      const page = await firstValueFrom(
        this.feedApi.list({ localityId, radiusKm, categoryIds, cursor: feed.nextCursor }),
      );
      // A refresh meanwhile starts the list again.
      if (this.feed() === feed) {
        this.feed.set({ ...feed, items: [...feed.items, ...page.items], nextCursor: page.nextCursor });
      }
    } catch {
      // Scrolling to the end again retries.
    } finally {
      await (event.target as HTMLIonInfiniteScrollElement).complete();
    }
  }

  protected async chooseCategories(): Promise<void> {
    const { CategoryFilterModal } = await import('./category-filter-modal');
    const modal = await this.modals.create({
      component: CategoryFilterModal,
      componentProps: { selected: this.categories.selected() },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<FeedCategory[]>();
    if (role === 'done' && data) await this.categories.set(data);
  }

  protected showAllCategories(): void {
    void this.categories.set([]);
  }

  protected widen(): void {
    const localityId = this.area()?.locality.id;
    if (localityId) this.radius.set({ localityId, km: WIDER_RADIUS_KM });
  }

  protected retry(): void {
    void this.reload();
  }

  protected ask(): void {
    void this.router.navigateByUrl('/ask');
  }

  protected changeArea(): void {
    void this.nav.navigateForward(['/area'], { queryParams: { next: '/home' } });
  }

  private reload(): Promise<boolean> {
    const filter = this.filter();
    return filter ? this.load(filter) : Promise.resolve(true);
  }

  /** The first page; true when it arrived. Only the latest load counts. */
  private async load(filter: FeedFilter): Promise<boolean> {
    const load = ++this.loads;
    try {
      const page = await firstValueFrom(this.feedApi.list(filter));
      if (load === this.loads) {
        this.feed.set({ ...filter, ...page });
        this.failure.set(null);
      }
      return true;
    } catch (error) {
      if (load === this.loads) this.failure.set({ filter, error });
      return false;
    }
  }

  private async toast(message: string): Promise<void> {
    const toast = await this.toasts.create({
      message,
      duration: 3000,
      position: 'bottom',
      positionAnchor: 'tab-bar',
    });
    await toast.present();
  }
}

function sameFilter(a: FeedFilter, b: FeedFilter | null): boolean {
  return (
    !!b &&
    a.localityId === b.localityId &&
    a.radiusKm === b.radiusKm &&
    a.categoryIds.length === b.categoryIds.length &&
    a.categoryIds.every((id, i) => id === b.categoryIds[i])
  );
}
