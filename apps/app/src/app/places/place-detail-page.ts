import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { apiErrorKind, PlacesApi, SuggestionsApi } from '@whereisit/api-client';
import { MESSAGES } from '../i18n/messages';
import { PinMap } from '../map/pin-map';
import { directionsUrl, externalLinkTarget } from './directions';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * A place as anyone sees it (PLACE-02), docs/design/UX.md §3, with what
 * locals said about it in their suggestions, newest first. Confirmations
 * arrive with the outcome loop (S08). A merged place opens the place it was
 * folded into.
 */
@Component({
  selector: 'wi-place-detail-page',
  imports: [
    EmptyState,
    ErrorState,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    PinMap,
    RouterLink,
  ],
  templateUrl: './place-detail-page.html',
  styleUrl: './place-detail-page.scss',
})
export class PlaceDetailPage {
  protected readonly m = inject(MESSAGES);
  private readonly placesApi = inject(PlacesApi);
  private readonly suggestionsApi = inject(SuggestionsApi);
  private readonly nav = inject(NavController);

  /** From the route, `/places/:id`. */
  readonly id = input.required<string>();

  protected readonly place = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.placesApi.byId(params),
  });

  /** What locals said about it when suggesting it. */
  protected readonly quotes = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.suggestionsApi.forPlace(params),
  });

  /** The place once loaded; reading `value()` of a failed resource throws. */
  private readonly loaded = computed(() => (this.place.hasValue() ? this.place.value() : null));

  protected readonly view = computed(() => {
    const place = this.loaded();
    if (place) return place.status === 'merged' ? 'loading' : 'ready';
    const error = this.place.error();
    if (!error) return 'loading';
    // A malformed id in a link is as missing as a removed place.
    const kind = apiErrorKind(error);
    return kind === 'not-found' || kind === 'invalid' ? 'not-found' : 'error';
  });

  protected readonly directions = computed(() => {
    const place = this.loaded();
    return place ? directionsUrl(place.location, place.name) : '';
  });

  protected readonly linkTarget = externalLinkTarget();

  constructor() {
    effect(() => {
      const place = this.loaded();
      if (place?.status === 'merged' && place.mergedIntoId) {
        const target = place.mergedIntoId;
        untracked(() => void this.nav.navigateForward(['/places', target], { replaceUrl: true }));
      }
    });
  }
}
