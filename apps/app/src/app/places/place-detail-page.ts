import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { apiErrorKind, PlacesApi } from '@whereisit/api-client';
import type { LatLng } from '@whereisit/shared-models';
import { MESSAGES } from '../i18n/messages';
import { PinMap } from '../map/pin-map';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * A link that opens the phone's own maps app with directions: the Android
 * chooser through `geo:`, Apple Maps on iOS, Google Maps on the web.
 */
export function directionsUrl(
  point: LatLng,
  name: string,
  platform: string = Capacitor.getPlatform(),
): string {
  const at = `${point.lat},${point.lng}`;
  if (platform === 'android') return `geo:0,0?q=${at}(${encodeURIComponent(name)})`;
  if (platform === 'ios') return `https://maps.apple.com/?daddr=${at}&q=${encodeURIComponent(name)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${at}`;
}

/**
 * A place as anyone sees it (PLACE-02), docs/design/UX.md §3. What locals say
 * arrives with suggestions (S07) and confirmations with the outcome loop (S08).
 * A merged place opens the place it was folded into.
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
  private readonly nav = inject(NavController);

  /** From the route, `/places/:id`. */
  readonly id = input.required<string>();

  protected readonly place = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.placesApi.byId(params),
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

  /** Links open outside the app on the web; on a phone the system hands them to the maps app. */
  protected readonly linkTarget = Capacitor.isNativePlatform() ? null : '_blank';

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
