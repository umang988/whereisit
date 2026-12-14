import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, apiErrorKind, CatalogApi, GeoApi, PlacesApi } from '@whereisit/api-client';
import type {
  GeoSearchResultDto,
  LatLng,
  PlaceDto,
  PlaceSummaryDto,
  SimilarPlaceDto,
  Weekday,
} from '@whereisit/shared-models';
import { suggestCategories } from '@whereisit/shared-models/category-suggest';
import { firstValueFrom } from 'rxjs';
import { AreaStore } from '../area/area-store';
import { DeviceLocation } from '../area/device-location';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { PinMap, STREET_ZOOM } from '../map/pin-map';
import { PhotoDraft } from '../media/photo-draft';
import { PhotoField } from '../media/photo-field';
import { PhotoUploader } from '../media/photo-uploader';
import { commonErrorMessage, errorCode, errorNumber } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { KeyboardState } from '../ui/keyboard-state';

/** Same bounds as the API (createPlaceSchema in shared-models). */
const NAME_MAX = 80;
const ADDRESS_MAX = 200;
const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** Wait this long after the last change to the name or the pin before looking for similar places. */
export const SIMILAR_CHECK_DELAY_MS = 600;

/** A fix less precise than this can't put the pin on the right shop. */
const PRECISE_ENOUGH_METERS = 100;

/**
 * Same rule as `placePhoneSchema` in shared-models (the app imports only types
 * from there): a mobile, or a landline with its area code, as +91 and 10 digits.
 */
export function placePhoneE164(typed: string): string | null {
  const digits = typed
    .replace(/[\s\-().]/g, '')
    .replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^[2-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

type Field = 'name' | 'categoryId' | 'pin' | 'addressText' | 'phone' | 'hours' | 'form';
type FieldErrors = Partial<Record<Field, string>>;

interface HoursDraft {
  opens: string;
  closes: string;
  closedDays: Weekday[];
}

/**
 * Add a place that isn't listed (PLACE-01), docs/design/UX.md §3. Anyone can
 * fill it in; adding asks for sign-in and a verified phone, like suggesting.
 * Similar places near the pin are offered first, before anyone signs in
 * (PLACE-03). In `page` mode adding opens the new place; in `pick` mode
 * (opened over another screen) the modal closes with it, role `picked`.
 */
@Component({
  selector: 'wi-add-place-page',
  imports: [
    ErrorState,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonTextarea,
    IonTitle,
    IonToolbar,
    PhotoField,
    PinMap,
  ],
  templateUrl: './add-place-page.html',
  styleUrl: './add-place-page.scss',
})
export class AddPlacePage {
  protected readonly m = inject(MESSAGES);
  private readonly catalogApi = inject(CatalogApi);
  private readonly placesApi = inject(PlacesApi);
  private readonly geoApi = inject(GeoApi);
  private readonly area = inject(AreaStore).area;
  private readonly session = inject(Session);
  private readonly gate = inject(AuthGate);
  private readonly location = inject(DeviceLocation);
  private readonly modals = inject(ModalController);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);
  private readonly map = viewChild(PinMap);
  private readonly mapElement = viewChild('pinMap', { read: ElementRef });
  private readonly searchInput = viewChild('searchInput', { read: ElementRef });
  private readonly locateError = viewChild('locateError', { read: ElementRef });
  private readonly content = viewChild(IonContent);
  private readonly injector = inject(Injector);
  protected readonly keyboardOpen = inject(KeyboardState).open;

  readonly mode = input<'page' | 'pick'>('page');
  /** Where the map opens. The area being browsed when left out. */
  readonly start = input<LatLng | null>(null);

  protected readonly nameMax = NAME_MAX;
  protected readonly addressMax = ADDRESS_MAX;
  protected readonly weekdays = WEEKDAYS;

  protected readonly categories = rxResource({ stream: () => this.catalogApi.categories() });

  private readonly clientRef = crypto.randomUUID();
  protected readonly name = signal('');
  /** Undefined: follow the suggestion from the name. */
  protected readonly chosenCategory = signal<string | undefined>(undefined);
  /** Null until the person puts the pin somewhere: the area's centre is rarely the place. */
  protected readonly pin = signal<LatLng | null>(null);
  protected readonly approximate = signal(false);
  protected readonly locating = signal(false);
  protected readonly locateMessage = signal<string | null>(null);
  protected readonly searchOpen = signal(false);
  protected readonly searchText = signal('');
  protected readonly searching = signal(false);
  protected readonly searchedFor = signal('');
  protected readonly searchResults = signal<GeoSearchResultDto[] | null>(null);
  protected readonly searchError = signal<string | null>(null);
  protected readonly addressText = signal('');
  protected readonly phone = signal('');
  protected readonly hours = signal<HoursDraft | null>(null);
  protected readonly photo = new PhotoDraft(inject(PhotoUploader), 'place_photo', this.m, () =>
    this.session.signedIn(),
  );

  /** Similar places near the pin, from the check as the form changes or from the API's refusal. */
  private readonly candidates = signal<SimilarPlaceDto[]>([]);
  /** Places the person said are different (`notDuplicateOf`). */
  private readonly different = signal<string[]>([]);
  protected readonly similar = computed(() =>
    this.candidates().filter((place) => !this.different().includes(place.id)),
  );
  private similarChecks = 0;

  protected readonly errors = signal<FieldErrors>({});
  protected readonly busy = signal(false);

  protected readonly suggestion = computed(() => {
    if (!this.categories.hasValue()) return null;
    return suggestCategories(this.name(), this.categories.value(), 1)[0] ?? null;
  });

  /** What the select shows: the choice, else the suggestion, else its placeholder. */
  protected readonly categoryValue = computed(() => this.chosenCategory() ?? this.suggestion()?.id);

  protected readonly mapCenter = computed(
    () => this.start() ?? this.area()?.locality.centroid ?? { lat: 0, lng: 0 },
  );

  /** The area last chosen in search, while the person still has to put the pin on the place. */
  private readonly searchedArea = signal<GeoSearchResultDto | null>(null);
  /** Without a map, a searched area's middle stands in for the pin. */
  private readonly areaPin = signal<string | null>(null);

  protected readonly pinNote = computed(() => {
    const areaPin = this.areaPin();
    if (areaPin) return this.m.addPlace.areaOnly(areaPin);
    if (this.approximate()) return this.m.addPlace.approximate;
    if (this.pin()) return this.m.addPlace.pinPlaced;
    return this.searchedArea() ? this.m.addPlace.afterSearch : this.m.addPlace.mapHelp;
  });

  constructor() {
    // Look for the same place nearby once the name and the pin settle.
    effect((onCleanup) => {
      const name = this.name().trim();
      const pin = this.pin();
      if (name.length < 2 || !pin) return;
      const timer = setTimeout(() => void this.checkSimilar(name, pin), SIMILAR_CHECK_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.photo.destroy());
  }

  protected chooseCategory(event: CustomEvent<{ value: string | undefined }>): void {
    const value = event.detail.value;
    // The select reports the suggestion it was shown too; only a change is a choice.
    if (!value || value === this.categoryValue()) return;
    this.chosenCategory.set(value);
    this.clearError('categoryId');
  }

  /** The person moved the map, or the pin was moved for them. */
  protected pinMoved(point: LatLng): void {
    this.pin.set(point);
    this.approximate.set(false);
    this.locateMessage.set(null);
    this.searchedArea.set(null);
    this.areaPin.set(null);
    this.clearError('pin');
  }

  protected async useMyLocation(): Promise<void> {
    if (this.locating()) return;
    this.locating.set(true);
    this.locateMessage.set(null);
    try {
      const found = await this.location.locatePrecise();
      if (found.kind !== 'found') {
        this.locateMessage.set(this.m.addPlace.locate[found.kind]);
        this.reveal(this.locateError);
        return;
      }
      const rough = found.accuracyMeters > PRECISE_ENOUGH_METERS;
      this.moveMap(found.point, rough ? 15 : STREET_ZOOM + 1);
      this.approximate.set(rough);
    } finally {
      this.locating.set(false);
    }
  }

  protected toggleSearch(): void {
    this.searchOpen.update((open) => !open);
    this.searchResults.set(null);
    this.searchError.set(null);
    this.locateMessage.set(null);
    // Straight into the field, keyboard open.
    if (this.searchOpen()) afterNextRender(() => void this.focusSearch(), { injector: this.injector });
  }

  protected async search(event?: Event): Promise<void> {
    event?.preventDefault();
    const query = this.searchText().trim();
    const city = this.area()?.city.slug;
    if (query.length < 2 || !city || this.searching()) return;
    this.searching.set(true);
    this.searchError.set(null);
    try {
      const results = await firstValueFrom(this.geoApi.search(query, city));
      this.searchedFor.set(query);
      this.searchResults.set(results);
      // Close the keyboard so the results show.
      this.nativeSearchInput()?.blur();
    } catch (error) {
      this.searchResults.set(null);
      this.searchError.set(commonErrorMessage(error, this.m));
    } finally {
      this.searching.set(false);
    }
  }

  /**
   * Search finds an area, not the place: the map moves there and the person
   * puts the pin on the place. Without a map, the area's middle is the pin.
   */
  protected chooseResult(result: GeoSearchResultDto): void {
    const map = this.map();
    if (map?.state() === 'ready') {
      map.showArea(result.point, 15);
      this.pin.set(null);
      this.approximate.set(false);
      this.areaPin.set(null);
      this.searchedArea.set(result);
    } else {
      this.pinMoved(result.point);
      this.areaPin.set(result.label);
    }
    this.searchOpen.set(false);
    this.searchResults.set(null);
    // The map, scrolled past while searching, is where the next step happens.
    this.reveal(this.mapElement);
  }

  protected addHours(): void {
    this.hours.set({ opens: '', closes: '', closedDays: [] });
  }

  protected removeHours(): void {
    this.hours.set(null);
    this.clearError('hours');
  }

  protected setHours(change: Partial<HoursDraft>): void {
    this.hours.update((hours) => (hours ? { ...hours, ...change } : hours));
    this.clearError('hours');
  }

  protected toggleDay(day: Weekday): void {
    const hours = this.hours();
    if (!hours) return;
    const closed = hours.closedDays.includes(day)
      ? hours.closedDays.filter((d) => d !== day)
      : WEEKDAYS.filter((d) => d === day || hours.closedDays.includes(d));
    this.setHours({ closedDays: closed });
  }

  /** "Yes, it's this one": the place is already here, so open it (or pick it) instead. */
  protected async useExisting(place: PlaceSummaryDto): Promise<void> {
    if (this.mode() === 'pick') {
      await this.modals.dismiss(place, 'picked');
      return;
    }
    await this.nav.navigateForward(['/places', place.id], { replaceUrl: true });
  }

  /** "No, it's a different place". */
  protected notTheSame(): void {
    this.different.update((ids) => [...ids, ...this.similar().map((place) => place.id)]);
    this.clearError('form');
  }

  protected close(): void {
    void this.modals.dismiss(undefined, 'cancel');
  }

  protected async add(): Promise<void> {
    if (this.busy()) return;
    const checked = this.validate();
    this.errors.set(checked.errors);
    if (!checked.ok) return;

    this.busy.set(true);
    try {
      if (!(await this.gate.requireVerifiedPhone('addPlace'))) return;
      const photoId = await this.photo.mediaIdForSend();
      if (photoId === false) return;
      const pin = this.pin();
      const categoryId = this.categoryValue();
      if (!pin || !categoryId) return;
      const place = await firstValueFrom(
        this.placesApi.create({
          clientRef: this.clientRef,
          name: this.name(),
          categoryId,
          location: pin,
          addressText: this.addressText(),
          phone: checked.phone,
          hours: this.hours(),
          photoId,
          notDuplicateOf: this.different(),
        }),
      );
      await this.added(place);
    } catch (error) {
      this.errors.set(this.serverErrors(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async added(place: PlaceDto): Promise<void> {
    if (this.mode() === 'pick') {
      await this.modals.dismiss(place, 'picked');
      return;
    }
    await this.nav.navigateForward(['/places', place.id], { replaceUrl: true });
    const toast = await this.toasts.create({
      message: this.m.addPlace.added,
      duration: 2500,
      position: 'bottom',
    });
    await toast.present();
  }

  /** Ionic builds its native input after Angular renders: wait for it, then focus. */
  private async focusSearch(): Promise<void> {
    const host = this.searchInput()?.nativeElement as
      | (HTMLElement & { componentOnReady?: () => Promise<unknown>; setFocus?: () => Promise<void> })
      | undefined;
    await host?.componentOnReady?.();
    await host?.setFocus?.();
  }

  private nativeSearchInput(): HTMLInputElement | null {
    const host = this.searchInput()?.nativeElement as HTMLElement | undefined;
    return host?.querySelector('input') ?? null;
  }

  /** Scrolls something into view once it has rendered, for a change the person might not see. */
  private reveal(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(
      () => target()?.nativeElement.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }),
      { injector: this.injector },
    );
  }

  private moveMap(point: LatLng, zoom: number): void {
    const map = this.map();
    if (map) map.moveTo(point, zoom);
    else this.pinMoved(point);
  }

  private async checkSimilar(name: string, pin: LatLng): Promise<void> {
    const check = ++this.similarChecks;
    try {
      const found = await firstValueFrom(
        this.placesApi.similar({ name, lat: pin.lat, lng: pin.lng }),
      );
      if (check === this.similarChecks) this.candidates.set(found);
    } catch {
      // Adding checks again on the server.
    }
  }

  /** The problems the app can see for itself; the API checks the same rules. */
  private validate(): { ok: boolean; errors: FieldErrors; phone: string | null } {
    const errors: FieldErrors = {};
    if (this.name().trim().replace(/\s+/g, ' ').length < 2) errors.name = this.m.addPlace.errors.name;
    if (!this.categoryValue()) errors.categoryId = this.m.addPlace.errors.category;
    if (!this.pin()) errors.pin = this.m.addPlace.errors.pin;

    let phone: string | null = null;
    if (this.phone().trim()) {
      phone = placePhoneE164(this.phone());
      if (!phone) errors.phone = this.m.addPlace.errors.phone;
    }

    const hours = this.hours();
    if (hours) {
      if (!hours.opens || !hours.closes || hours.opens === hours.closes) {
        errors.hours = this.m.addPlace.errors.hours;
      } else if (hours.closedDays.length === WEEKDAYS.length) {
        errors.hours = this.m.addPlace.errors.hoursClosedDays;
      }
    }
    if (this.similar().length > 0) errors.form = this.m.addPlace.errors.duplicate;
    return { ok: Object.keys(errors).length === 0, errors, phone };
  }

  private serverErrors(error: unknown): FieldErrors {
    const code = errorCode(error);
    if (code === 'possible_duplicate') {
      const body = (error as ApiError).body as { candidates?: SimilarPlaceDto[] };
      this.candidates.set(body.candidates ?? []);
      void this.content()?.scrollToPoint(0, 0, 300);
      return { form: this.m.addPlace.errors.duplicate };
    }
    if (code === 'outside_area') return { pin: this.m.addPlace.errors.outsideArea };
    if (apiErrorKind(error) === 'rate-limited') {
      return { form: this.m.addPlace.errors.tooMany(errorNumber(error, 'retryAfterSeconds') ?? 3600) };
    }
    if (error instanceof ApiError && error.kind === 'invalid' && error.issues.length > 0) {
      const offensive = code === 'content_not_allowed';
      const errors: FieldErrors = {};
      for (const issue of error.issues) {
        if (issue.path === 'name') {
          errors.name = offensive ? this.m.addPlace.errors.offensive : this.m.addPlace.errors.name;
        } else if (issue.path === 'addressText') errors.addressText = this.m.addPlace.errors.offensive;
        else if (issue.path === 'categoryId') errors.categoryId = this.m.addPlace.errors.category;
        else if (issue.path === 'phone') errors.phone = this.m.addPlace.errors.phone;
        else if (issue.path.startsWith('hours')) errors.hours = this.m.addPlace.errors.hours;
        else if (issue.path.startsWith('location')) errors.pin = this.m.addPlace.errors.pin;
        else if (issue.path === 'photoId') {
          this.photo.remove();
          this.photo.error.set(this.m.photo.errors.failed);
        } else errors.form = this.m.errors.serverShort;
      }
      return errors;
    }
    return { form: commonErrorMessage(error, this.m) };
  }

  protected clearError(field: Field): void {
    if (!(field in this.errors())) return;
    this.errors.update((errors) => {
      const rest = { ...errors };
      delete rest[field];
      return rest;
    });
  }
}
