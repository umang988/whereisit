import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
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
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { RequestsApi } from '@whereisit/api-client';
import type { RequestDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AreaButton } from '../area/area-button';
import { AreaStore } from '../area/area-store';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { commonErrorMessage } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

interface Feed {
  localityId: string;
  items: RequestDto[];
  nextCursor: string | null;
}

/**
 * "Can you help?": requests in the area being browsed, newest first. The
 * ranked feed with nearby areas and filters arrives with FEED-01 (S07).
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
  private readonly requestsApi = inject(RequestsApi);
  private readonly nav = inject(NavController);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastController);

  private readonly feed = signal<Feed | null>(null);
  private readonly failure = signal<{ error: unknown } | null>(null);
  private loads = 0;
  private entered = false;

  /** The feed of the area being browsed; one from an area just left doesn't count. */
  protected readonly current = computed(() => {
    const feed = this.feed();
    return feed && feed.localityId === this.area()?.locality.id ? feed : null;
  });

  protected readonly view = computed(() => {
    const feed = this.current();
    if (feed) return feed.items.length > 0 ? 'list' : 'empty';
    return this.failure() ? 'error' : 'loading';
  });

  protected readonly error = computed(() => this.failure()?.error);

  protected readonly areaName = computed(() => this.area()?.locality.name ?? '');

  constructor() {
    effect(() => {
      const localityId = this.area()?.locality.id;
      if (localityId) untracked(() => void this.load(localityId));
    });
  }

  /** Back on Home, for example after posting: show what's new. */
  ionViewWillEnter(): void {
    if (this.entered) void this.reload();
    this.entered = true;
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
      const page = await firstValueFrom(
        this.requestsApi.list({ localityId: feed.localityId, cursor: feed.nextCursor }),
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
    const localityId = this.area()?.locality.id;
    return localityId ? this.load(localityId) : Promise.resolve(true);
  }

  /** The first page; true when it arrived. Only the latest load counts. */
  private async load(localityId: string): Promise<boolean> {
    const load = ++this.loads;
    try {
      const page = await firstValueFrom(this.requestsApi.list({ localityId }));
      if (load === this.loads) {
        this.feed.set({ localityId, ...page });
        this.failure.set(null);
      }
      return true;
    } catch (error) {
      if (load === this.loads) this.failure.set({ error });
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
