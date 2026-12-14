import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonThumbnail } from '@ionic/angular/ion-thumbnail';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { CatalogApi, PlacesApi } from '@whereisit/api-client';
import type { PlaceSummaryDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AreaButton } from '../area/area-button';
import { AreaStore } from '../area/area-store';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

interface PlaceList {
  localityId: string;
  items: PlaceSummaryDto[];
  nextCursor: string | null;
}

/**
 * Search, and browse places and categories near me. For now: the places
 * added in the area, newest first, with "Add a place" (PLACE-01), and the
 * categories. Search arrives with FEED-03 and category pages with FEED-04.
 */
@Component({
  selector: 'wi-explore-page',
  imports: [
    AreaButton,
    EmptyState,
    ErrorState,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonSpinner,
    IonThumbnail,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.explore.title }}</ion-title>
        <ion-buttons slot="end">
          <ion-button routerLink="/places/new">
            <ion-icon slot="start" name="add" aria-hidden="true" />
            {{ m.explore.addPlace }}
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
      <ion-toolbar>
        <wi-area-button />
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <section aria-labelledby="places-heading">
        <h2 id="places-heading" class="heading">{{ m.explore.places(areaName()) }}</h2>
        @if (places(); as list) {
          @if (list.items.length) {
            <ion-list>
              @for (place of list.items; track place.id) {
                <ion-item button lines="full" [detail]="false" [routerLink]="['/places', place.id]">
                  <ion-label>
                    <h3>{{ place.name }}</h3>
                    <p>{{ m.explore.placeMeta(place.category.name, place.confirmationsCount) }}</p>
                  </ion-label>
                  @if (place.photo; as photo) {
                    <ion-thumbnail slot="end">
                      <img [src]="photo.url" alt="" loading="lazy" />
                    </ion-thumbnail>
                  }
                </ion-item>
              }
            </ion-list>
            @if (list.nextCursor) {
              <div class="more">
                <ion-button fill="outline" [disabled]="loadingMore()" (click)="loadMore()">
                  @if (loadingMore()) {
                    <ion-spinner slot="start" name="crescent" aria-hidden="true" />
                  }
                  {{ m.explore.showMore }}
                </ion-button>
              </div>
            }
          } @else {
            <wi-empty-state
              icon="storefront-outline"
              [heading]="m.explore.noPlaces"
              [message]="m.explore.noPlacesMessage"
            >
              <ion-button routerLink="/places/new">{{ m.explore.addPlace }}</ion-button>
            </wi-empty-state>
          }
        } @else if (placesError()) {
          <wi-error-state [error]="placesError()" (retry)="reloadPlaces()" />
        } @else {
          <wi-list-skeleton [rows]="3" />
        }
      </section>

      @if (categories.error()) {
        <wi-error-state [error]="categories.error()" (retry)="categories.reload()" />
      } @else if (!categories.hasValue()) {
        <wi-list-skeleton [rows]="8" />
      } @else {
        <ion-list>
          <ion-list-header>
            <h2>{{ m.explore.categories }}</h2>
          </ion-list-header>
          @for (category of categories.value(); track category.id) {
            <ion-item>
              <ion-label>
                <h3>{{ category.name }}</h3>
                @if (category.synonyms.length) {
                  <p>{{ m.explore.alsoCalled(category.synonyms.join(', ')) }}</p>
                }
              </ion-label>
            </ion-item>
          } @empty {
            <wi-empty-state icon="grid-outline" [heading]="m.explore.noCategories" />
          }
        </ion-list>
      }
    </ion-content>
  `,
  styles: `
    ion-list-header h2,
    .heading {
      margin: 0;
      font-size: var(--wi-font-size-lg);
      font-weight: var(--wi-font-weight-bold);
    }
    .heading {
      padding: var(--wi-space-4) var(--wi-space-4) var(--wi-space-2);
    }
    .more {
      display: flex;
      justify-content: center;
      padding: var(--wi-space-3);
    }
    .more ion-button {
      min-height: var(--wi-touch-target);
    }
  `,
})
export class ExplorePage {
  protected readonly m = inject(MESSAGES);
  private readonly catalog = inject(CatalogApi);
  private readonly placesApi = inject(PlacesApi);
  private readonly area = inject(AreaStore).area;

  protected readonly categories = rxResource({ stream: () => this.catalog.categories() });

  private readonly list = signal<PlaceList | null>(null);
  protected readonly placesError = signal<unknown>(null);
  protected readonly loadingMore = signal(false);
  private loads = 0;
  private entered = false;

  /** The places of the area being browsed; a list from an area just left doesn't count. */
  protected readonly places = computed(() => {
    const list = this.list();
    return list && list.localityId === this.area()?.locality.id ? list : null;
  });

  protected readonly areaName = computed(() => this.area()?.locality.name ?? '');

  constructor() {
    effect(() => {
      const localityId = this.area()?.locality.id;
      if (localityId) untracked(() => void this.load(localityId));
    });
  }

  /** Back on Explore, for example after adding a place: show what's new. */
  ionViewWillEnter(): void {
    if (this.entered) this.reloadPlaces();
    this.entered = true;
  }

  protected reloadPlaces(): void {
    const localityId = this.area()?.locality.id;
    if (localityId) void this.load(localityId);
  }

  protected async loadMore(): Promise<void> {
    const list = this.places();
    if (!list?.nextCursor || this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      const page = await firstValueFrom(
        this.placesApi.list({ localityId: list.localityId, cursor: list.nextCursor }),
      );
      // A reload meanwhile starts the list again.
      if (this.list() === list) {
        this.list.set({ ...list, items: [...list.items, ...page.items], nextCursor: page.nextCursor });
      }
    } catch {
      // The button stays, to try again.
    } finally {
      this.loadingMore.set(false);
    }
  }

  /** The first page. Only the latest load counts. */
  private async load(localityId: string): Promise<void> {
    const load = ++this.loads;
    this.placesError.set(null);
    try {
      const page = await firstValueFrom(this.placesApi.list({ localityId }));
      if (load === this.loads) this.list.set({ localityId, ...page });
    } catch (error) {
      if (load === this.loads && !this.places()) this.placesError.set(error);
    }
  }
}
