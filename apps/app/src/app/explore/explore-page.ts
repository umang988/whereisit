import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { CatalogApi } from '@whereisit/api-client';
import { AreaButton } from '../area/area-button';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * Search, and browse categories near me. Search arrives with FEED-03 and
 * category pages with FEED-04; for now this lists the categories.
 */
@Component({
  selector: 'wi-explore-page',
  imports: [
    AreaButton,
    EmptyState,
    ErrorState,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonTitle,
    IonToolbar,
    ListSkeleton,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.explore.title }}</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <wi-area-button />
      </ion-toolbar>
    </ion-header>
    <ion-content>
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
    ion-list-header h2 {
      margin: 0;
      font-size: var(--wi-font-size-lg);
      font-weight: var(--wi-font-weight-bold);
    }
  `,
})
export class ExplorePage {
  protected readonly m = inject(MESSAGES);
  private readonly catalog = inject(CatalogApi);

  protected readonly categories = rxResource({ stream: () => this.catalog.categories() });
}
