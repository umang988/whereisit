import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  type OnInit,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, apiErrorKind, PlacesApi, RequestsApi, SuggestionsApi } from '@whereisit/api-client';
import type {
  Affiliation,
  KnowledgeSource,
  NearbyPlaceDto,
  PlaceDto,
  PlaceSummaryDto,
  RequestDto,
} from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { commonErrorMessage, errorCode, errorNumber } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { KeyboardState } from '../ui/keyboard-state';
import { ListSkeleton } from '../ui/list-skeleton';
import { type ChosenPlace, emptySuggestDraft, type SuggestDraft, SuggestDraftStore } from './suggest-draft';

/** Same bounds as the API (createSuggestionSchema in shared-models). */
const BODY_MIN = 10;
const BODY_MAX = 1000;

/** Wait for a pause in typing before searching. */
export const SEARCH_DELAY_MS = 300;
/** Places listed while choosing. */
const RESULTS = 6;

const KNOWLEDGE: readonly KnowledgeSource[] = ['regular', 'once', 'heard'];
const AFFILIATIONS: readonly Affiliation[] = ['none', 'owner_or_staff', 'family_or_friend'];

type Field = 'place' | 'body' | 'knowledgeSource' | 'affiliation' | 'form';
type FieldErrors = Partial<Record<Field, string>>;

function chosen(place: NearbyPlaceDto | PlaceSummaryDto | PlaceDto): ChosenPlace {
  return {
    id: place.id,
    name: place.name,
    categoryName: place.category.name,
    localityName: 'localityName' in place ? place.localityName : place.area.locality.name,
    confirmationsCount: place.confirmationsCount,
  };
}

/**
 * Suggest a place, or give advice, on a request (ANS-01..03),
 * docs/design/UX.md §3. Anyone can fill it in; posting asks for sign-in and
 * the phone check. Places nearby in the request's category are offered first;
 * a place that isn't listed can be added without leaving. How they know is
 * required, and so is the answer about a connection when a place is chosen.
 * The draft stays on the device until it is posted.
 */
@Component({
  selector: 'wi-suggest-page',
  imports: [
    EmptyState,
    ErrorState,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
    IonSpinner,
    IonTextarea,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
  ],
  templateUrl: './suggest-page.html',
  styleUrl: './suggest-page.scss',
})
export class SuggestPage implements OnInit {
  protected readonly m = inject(MESSAGES);
  private readonly requestsApi = inject(RequestsApi);
  private readonly suggestionsApi = inject(SuggestionsApi);
  private readonly placesApi = inject(PlacesApi);
  private readonly session = inject(Session);
  private readonly gate = inject(AuthGate);
  private readonly drafts = inject(SuggestDraftStore);
  private readonly modals = inject(ModalController);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);
  protected readonly keyboardOpen = inject(KeyboardState).open;

  /** From the route, `/requests/:id/suggest`. */
  readonly id = input.required<string>();

  protected readonly knowledgeSources = KNOWLEDGE;
  protected readonly affiliations = AFFILIATIONS;
  protected readonly bodyMax = BODY_MAX;

  protected readonly request = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.requestsApi.byId(params),
  });
  /** What's already suggested, to point at instead of suggesting a place twice. */
  protected readonly existing = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.suggestionsApi.forRequest(params),
  });

  /** Reading `value()` of a failed resource throws. */
  protected readonly loaded = computed<RequestDto | null>(() =>
    this.request.hasValue() ? this.request.value() : null,
  );

  protected readonly view = computed(() => {
    const request = this.loaded();
    if (request) {
      if (request.author.id === this.session.user()?.id) return 'own';
      return ['open', 'answered'].includes(request.status) ? 'ready' : 'closed';
    }
    const error = this.request.error();
    if (!error) return 'loading';
    const kind = apiErrorKind(error);
    return kind === 'not-found' || kind === 'invalid' ? 'not-found' : 'error';
  });

  private clientRef = emptySuggestDraft('').clientRef;
  protected readonly place = signal<ChosenPlace | null>(null);
  protected readonly body = signal('');
  protected readonly knowledgeSource = signal<KnowledgeSource | null>(null);
  protected readonly affiliation = signal<Affiliation | null>(null);

  protected readonly query = signal('');
  protected readonly results = signal<NearbyPlaceDto[] | null>(null);
  protected readonly searchFailed = signal(false);
  /** What the results are for: a name typed, or the request's category. */
  protected readonly resultsFor = signal<{ typed: string } | { category: string } | null>(null);
  private searches = 0;

  protected readonly errors = signal<FieldErrors>({});
  protected readonly busy = signal(false);
  private readonly restored = signal(false);
  private waitingForConnection = false;

  /** The suggestion already on the request for the chosen place, if any. */
  protected readonly alreadySuggested = computed(() => {
    const place = this.place();
    if (!place || !this.existing.hasValue()) return null;
    return this.existing.value().find((s) => s.place?.id === place.id) ?? null;
  });

  /** Place ids already suggested on this request, to mark in the results. */
  protected readonly suggestedIds = computed(
    () =>
      new Set(this.existing.hasValue() ? this.existing.value().flatMap((s) => s.place?.id ?? []) : []),
  );

  constructor() {
    // Keep the draft on the device as it changes. An untouched form leaves nothing behind.
    effect(() => {
      const draft = this.currentDraft();
      if (!this.restored()) return;
      void (isUntouched(draft) ? this.drafts.clear(draft.requestId) : this.drafts.save(draft));
    });
    // Search as the person types, or list the request's category nearby.
    effect((onCleanup) => {
      const request = this.loaded();
      const typed = this.query().trim();
      if (!request || this.place()) return;
      // The category list at once; names after a pause in typing.
      if (!typed) {
        untracked(() => void this.search(request, typed));
        return;
      }
      const timer = setTimeout(() => untracked(() => void this.search(request, typed)), SEARCH_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    const online = () => this.retryWhenOnline();
    globalThis.addEventListener?.('online', online);
    inject(DestroyRef).onDestroy(() => globalThis.removeEventListener?.('online', online));
  }

  async ngOnInit(): Promise<void> {
    const draft = await this.drafts.load(this.id());
    if (draft) this.restore(draft);
    this.restored.set(true);
  }

  protected typed(event: CustomEvent<{ value?: string | null }>): void {
    this.query.set(event.detail.value ?? '');
  }

  protected choose(place: NearbyPlaceDto): void {
    this.place.set(chosen(place));
    this.clearError('place');
  }

  protected changePlace(): void {
    this.place.set(null);
    this.affiliation.set(null);
    this.clearError('place');
    this.clearError('affiliation');
  }

  /** "Add a place that isn't listed": the add-place form over this one, closing with the place. */
  protected async addPlace(): Promise<void> {
    const request = this.loaded();
    if (!request) return;
    const { AddPlacePage } = await import('../places/add-place-page');
    const modal = await this.modals.create({
      component: AddPlacePage,
      componentProps: { mode: 'pick', start: request.area.locality.centroid },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<PlaceDto | PlaceSummaryDto>();
    if (role === 'picked' && data) {
      this.place.set(chosen(data));
      this.clearError('place');
    }
  }

  protected chooseKnowledge(event: CustomEvent<{ value?: unknown }>): void {
    const value = event.detail.value as KnowledgeSource;
    if (!KNOWLEDGE.includes(value)) return;
    this.knowledgeSource.set(value);
    this.clearError('knowledgeSource');
  }

  protected chooseAffiliation(event: CustomEvent<{ value?: unknown }>): void {
    const value = event.detail.value as Affiliation;
    if (!AFFILIATIONS.includes(value)) return;
    this.affiliation.set(value);
    this.clearError('affiliation');
  }

  protected backToRequest(): void {
    void this.nav.navigateBack(['/requests', this.id()]);
  }

  protected async post(): Promise<void> {
    if (this.busy()) return;
    const checked = this.validate();
    this.errors.set(checked);
    if (Object.keys(checked).length > 0) return;

    this.busy.set(true);
    this.waitingForConnection = false;
    try {
      if (!(await this.gate.requireVerifiedPhone('suggest'))) return;
      if (!(await this.gate.requireName('suggest'))) return;
      // Signed in just now as the asker: the page says so instead.
      if (this.view() !== 'ready') return;
      const place = this.place();
      await firstValueFrom(
        this.suggestionsApi.create(this.id(), {
          clientRef: this.clientRef,
          body: this.body(),
          placeId: place?.id ?? null,
          knowledgeSource: this.knowledgeSource() ?? 'regular',
          // Without a place there is nothing to be connected to.
          affiliation: place ? (this.affiliation() ?? 'none') : 'none',
        }),
      );
      await this.posted();
    } catch (error) {
      this.errors.set(this.serverErrors(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async search(request: RequestDto, typed: string): Promise<void> {
    const search = ++this.searches;
    const category = request.category;
    const byName = typed.length >= 2;
    if (!byName && !category) {
      this.results.set([]);
      this.resultsFor.set(null);
      return;
    }
    this.searchFailed.set(false);
    try {
      const found = await firstValueFrom(
        this.placesApi.search({
          ...request.area.locality.centroid,
          ...(byName ? { q: typed } : { categoryId: category?.id }),
          limit: RESULTS,
        }),
      );
      if (search !== this.searches) return;
      this.results.set(found);
      this.resultsFor.set(byName ? { typed } : { category: category?.name ?? '' });
    } catch {
      if (search !== this.searches) return;
      this.results.set([]);
      this.searchFailed.set(true);
    }
  }

  private async posted(): Promise<void> {
    await this.drafts.clear(this.id());
    this.restore(emptySuggestDraft(this.id()));
    this.errors.set({});
    await this.nav.navigateBack(['/requests', this.id()]);
    const toast = await this.toasts.create({ message: this.m.suggest.posted, duration: 2500, position: 'bottom' });
    await toast.present();
  }

  /** Posts the saved suggestion once the connection is back, if a post failed for want of one. */
  private retryWhenOnline(): void {
    if (this.waitingForConnection && !this.busy()) void this.post();
  }

  private restore(draft: SuggestDraft): void {
    this.clientRef = draft.clientRef;
    this.place.set(draft.place);
    this.body.set(draft.body);
    this.knowledgeSource.set(draft.knowledgeSource);
    this.affiliation.set(draft.affiliation);
  }

  private currentDraft(): SuggestDraft {
    return {
      requestId: this.id(),
      clientRef: this.clientRef,
      place: this.place(),
      body: this.body(),
      knowledgeSource: this.knowledgeSource(),
      affiliation: this.affiliation(),
      savedAt: 0,
    };
  }

  /** The problems the app can see for itself; the API checks the same rules. */
  private validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (this.alreadySuggested()) errors.place = this.m.suggest.alreadySuggested;
    if (this.body().trim().replace(/\s+/g, ' ').length < BODY_MIN) errors.body = this.m.suggest.errors.body;
    if (!this.knowledgeSource()) errors.knowledgeSource = this.m.suggest.errors.how;
    if (this.place() && !this.affiliation()) errors.affiliation = this.m.suggest.errors.connected;
    return errors;
  }

  private serverErrors(error: unknown): FieldErrors {
    const kind = apiErrorKind(error);
    const e = this.m.suggest.errors;
    if (kind === 'network') {
      this.waitingForConnection = true;
      return { form: e.offline };
    }
    if (kind === 'rate-limited') {
      return { form: e.tooManyHour(errorNumber(error, 'retryAfterSeconds') ?? 3600) };
    }
    switch (errorCode(error)) {
      case 'content_not_allowed':
        return { body: e.offensive };
      case 'contact_details_not_allowed':
        return { body: e.contact };
      case 'place_unavailable':
        return { place: e.placeUnavailable };
      case 'already_suggested':
        this.existing.reload();
        return { place: this.m.suggest.alreadySuggested };
      case 'too_many_on_request':
        return { form: e.tooMany };
      case 'request_closed':
        return { form: e.closed };
      case 'own_request':
        return { form: e.ownRequest };
    }
    if (error instanceof ApiError && kind === 'invalid' && error.issues.some((i) => i.path === 'body')) {
      return { body: e.body };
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

function isUntouched(draft: SuggestDraft): boolean {
  return !draft.place && !draft.body.trim() && !draft.knowledgeSource && !draft.affiliation;
}
