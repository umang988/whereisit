import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  type OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, apiErrorKind, CatalogApi, RequestsApi } from '@whereisit/api-client';
import type { AreaDto, MediaDto, Urgency } from '@whereisit/shared-models';
import { suggestCategories } from '@whereisit/shared-models/category-suggest';
import { firstValueFrom } from 'rxjs';
import { AreaStore, type SelectedArea } from '../area/area-store';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { photoErrorMessage, PhotoUploader } from '../media/photo-uploader';
import { commonErrorMessage, errorCode, errorNumber } from '../ui/error-message';
import { type AskDraft, AskDraftStore, emptyDraft } from './ask-draft';

/** Same bounds as the API (createRequestSchema in shared-models). */
const TITLE_MIN = 10;
const TITLE_MAX = 140;
const BODY_MAX = 2000;
const BUDGET_MAX = 10_000_000;

type Field = 'title' | 'body' | 'categoryId' | 'localityId' | 'photo' | 'budget' | 'form';
type FieldErrors = Partial<Record<Field, string>>;

/**
 * The photo, from picking to uploaded. A photo picked before signing in is
 * held on the device and uploads at Post, once the person has an account.
 */
type PhotoState =
  | { status: 'preparing'; prepared: Promise<Blob> }
  | { status: 'held' | 'failed'; blob: Blob; preview: string }
  | { status: 'uploading'; blob: Blob; preview: string; done: Promise<MediaDto | null> }
  | { status: 'ready'; media: MediaDto; preview: string };

const URGENCIES: readonly Urgency[] = ['today', 'this_week', 'whenever'];

/**
 * Post a request (ASK-01), docs/design/UX.md §3. One screen with smart
 * defaults: the category is suggested from the text, the area is the one
 * being browsed. Anyone can fill it in; sign-in is asked for at Post. The
 * draft stays on the device until it is posted.
 */
@Component({
  selector: 'wi-ask-page',
  imports: [
    IonButton,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonTextarea,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './ask-page.html',
  styleUrl: './ask-page.scss',
})
export class AskPage implements OnInit {
  protected readonly m = inject(MESSAGES);
  private readonly catalogApi = inject(CatalogApi);
  private readonly requestsApi = inject(RequestsApi);
  private readonly browsingArea = inject(AreaStore).area;
  private readonly session = inject(Session);
  private readonly gate = inject(AuthGate);
  private readonly drafts = inject(AskDraftStore);
  private readonly photos = inject(PhotoUploader);
  private readonly modals = inject(ModalController);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);

  private readonly injector = inject(Injector);
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly budgetInput = viewChild('budgetInput', { read: ElementRef });
  private readonly content = viewChild(IonContent);

  protected readonly urgencies = URGENCIES;
  protected readonly titleMax = TITLE_MAX;
  protected readonly bodyMax = BODY_MAX;

  protected readonly categories = rxResource({ stream: () => this.catalogApi.categories() });

  private clientRef = emptyDraft().clientRef;
  protected readonly title = signal('');
  protected readonly body = signal('');
  /** Undefined: follow the suggestion. Null: "Not sure". */
  protected readonly chosenCategory = signal<string | null | undefined>(undefined);
  /** Null: the area being browsed. */
  protected readonly chosenArea = signal<SelectedArea | null>(null);
  protected readonly urgency = signal<Urgency>('this_week');
  /** Null: no budget. */
  protected readonly budget = signal<string | null>(null);
  protected readonly photo = signal<PhotoState | null>(null);

  protected readonly errors = signal<FieldErrors>({});
  protected readonly busy = signal(false);
  /** Set once the saved draft is back, so an empty form doesn't overwrite it first. */
  private readonly restored = signal(false);
  private waitingForConnection = false;

  protected readonly suggestion = computed(() => {
    const categories = this.categories.value();
    if (!categories) return null;
    return suggestCategories(`${this.title()}\n${this.body()}`, categories, 1)[0] ?? null;
  });

  /** What the select shows: the choice, else the suggestion, else its placeholder. */
  protected readonly categoryValue = computed(() => {
    const chosen = this.chosenCategory();
    if (chosen === null) return '';
    return chosen ?? this.suggestion()?.id;
  });

  protected readonly area = computed(() => this.chosenArea() ?? this.browsingArea());
  protected readonly areaName = computed(() => {
    const area = this.area();
    return area ? this.m.area.name(area.locality.name, area.city.name) : '';
  });

  constructor() {
    // Keep the draft on the device as it changes (docs/design/UX.md §4).
    // An untouched form leaves nothing behind.
    effect(() => {
      const draft = this.currentDraft();
      if (!this.restored()) return;
      void (isUntouched(draft) ? this.drafts.clear() : this.drafts.save(draft));
    });
    const online = () => this.retryWhenOnline();
    globalThis.addEventListener?.('online', online);
    inject(DestroyRef).onDestroy(() => {
      globalThis.removeEventListener?.('online', online);
      this.forgetPreview(this.photo());
    });
  }

  async ngOnInit(): Promise<void> {
    const draft = await this.drafts.load();
    if (draft) this.restore(draft);
    this.restored.set(true);
  }

  protected chooseCategory(event: CustomEvent<{ value: string | undefined }>): void {
    const value = event.detail.value;
    // The select reports the suggestion it was shown too; only a change is a choice.
    if (value === this.categoryValue()) return;
    this.chosenCategory.set(value ? value : null);
    this.clearError('categoryId');
  }

  protected async chooseArea(): Promise<void> {
    const { AreaPickerPage } = await import('../area/area-picker-page');
    const modal = await this.modals.create({
      component: AreaPickerPage,
      componentProps: { mode: 'pick', pickFor: 'request', selected: this.area() },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<AreaDto>();
    if (role === 'picked' && data) {
      this.chosenArea.set(data);
      this.clearError('localityId');
    }
  }

  protected chooseUrgency(event: CustomEvent<{ value?: unknown }>): void {
    const value = event.detail.value as Urgency;
    if (URGENCIES.includes(value)) this.urgency.set(value);
  }

  protected pickPhoto(): void {
    this.fileInput().nativeElement.click();
  }

  protected async photoPicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so picking the same file again still fires
    if (!file) return;
    const prepared = this.photos.prepare(file);
    const state: PhotoState = { status: 'preparing', prepared };
    this.replacePhoto(state);
    this.clearError('photo');
    const blob = await prepared;
    if (this.photo() !== state) return; // removed or replaced meanwhile
    const preview = URL.createObjectURL(blob);
    if (this.session.signedIn()) void this.upload(blob, preview);
    else this.photo.set({ status: 'held', blob, preview });
  }

  protected retryPhoto(): void {
    const photo = this.photo();
    if (photo?.status === 'failed') void this.upload(photo.blob, photo.preview);
  }

  protected removePhoto(): void {
    this.replacePhoto(null);
    this.clearError('photo');
  }

  protected addBudget(): void {
    this.budget.set('');
    // Straight into the new field, with the number pad open.
    afterNextRender(() => void this.focusBudget(), { injector: this.injector });
  }

  /** Ionic builds its native input after Angular renders: wait for it, then focus. */
  private async focusBudget(): Promise<void> {
    const host = this.budgetInput()?.nativeElement as
      | (HTMLElement & { componentOnReady?: () => Promise<unknown>; setFocus?: () => Promise<void> })
      | undefined;
    await host?.componentOnReady?.();
    await host?.setFocus?.();
  }

  protected removeBudget(): void {
    this.budget.set(null);
    this.clearError('budget');
  }

  protected async post(): Promise<void> {
    if (this.busy()) return;
    const checked = this.validate();
    this.errors.set(checked.errors);
    if (!checked.ok) return;

    this.busy.set(true);
    this.waitingForConnection = false;
    try {
      if (!(await this.gate.requireName('post'))) return;
      const photoId = await this.photoForPost();
      if (photoId === false) return;
      const area = this.area();
      if (!area) return;
      const categories = this.categories.value();
      const chosen = this.chosenCategory();
      const request = await firstValueFrom(
        this.requestsApi.create({
          clientRef: this.clientRef,
          title: this.title(),
          body: this.body(),
          // Without the category list, the API suggests one from the text.
          categoryId:
            chosen !== undefined ? chosen : categories ? (this.suggestion()?.id ?? null) : undefined,
          localityId: area.locality.id,
          urgency: this.urgency(),
          budgetInr: checked.budget,
          photoId,
        }),
      );
      await this.posted(request.id);
    } catch (error) {
      this.errors.set(this.serverErrors(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** The id of the uploaded photo, null without one, or false when it couldn't be uploaded. */
  private async photoForPost(): Promise<string | null | false> {
    const photo = this.photo();
    if (!photo) return null;
    if (photo.status === 'ready') return photo.media.id;
    if (photo.status === 'preparing') {
      await photo.prepared; // photoPicked moves it on first
      return this.photoForPost();
    }
    const media =
      photo.status === 'uploading' ? await photo.done : await this.upload(photo.blob, photo.preview);
    return media ? media.id : false;
  }

  /** Uploads the photo, showing progress and failure on it. Null when it failed or was replaced. */
  private upload(blob: Blob, preview: string): Promise<MediaDto | null> {
    const done = this.photos.upload(blob, 'request_photo').then(
      (media) => {
        if (this.photo() !== state) return null;
        this.photo.set({ status: 'ready', media, preview });
        return media;
      },
      (error: unknown) => {
        if (this.photo() !== state) return null;
        this.photo.set({ status: 'failed', blob, preview });
        this.errors.update((errors) => ({ ...errors, photo: photoErrorMessage(error, this.m) }));
        return null;
      },
    );
    const state: PhotoState = { status: 'uploading', blob, preview, done };
    this.photo.set(state);
    return done;
  }

  private async posted(requestId: string): Promise<void> {
    this.restore(emptyDraft());
    await this.drafts.clear();
    void this.content()?.scrollToTop(); // a fresh form for the next request
    this.errors.set({});
    await this.nav.navigateForward(['/requests', requestId]);
    const toast = await this.toasts.create({
      message: this.m.ask.posted,
      duration: 2500,
      position: 'bottom',
    });
    await toast.present();
  }

  /** Posts the saved request once the connection is back, if a post failed for want of one. */
  private retryWhenOnline(): void {
    if (this.waitingForConnection && !this.busy()) void this.post();
  }

  private restore(draft: AskDraft): void {
    this.clientRef = draft.clientRef;
    this.title.set(draft.title);
    this.body.set(draft.body);
    this.chosenCategory.set(draft.categoryId);
    this.chosenArea.set(draft.area);
    this.urgency.set(draft.urgency);
    this.budget.set(draft.budget);
    this.replacePhoto(
      draft.photo ? { status: 'ready', media: draft.photo, preview: draft.photo.url } : null,
    );
  }

  private currentDraft(): AskDraft {
    const photo = this.photo();
    return {
      clientRef: this.clientRef,
      title: this.title(),
      body: this.body(),
      ...(this.chosenCategory() !== undefined ? { categoryId: this.chosenCategory() } : {}),
      area: this.chosenArea(),
      urgency: this.urgency(),
      budget: this.budget(),
      photo: photo?.status === 'ready' ? photo.media : null,
    };
  }

  private replacePhoto(next: PhotoState | null): void {
    const previous = this.photo();
    this.photo.set(next);
    const kept = next && 'preview' in next ? next.preview : null;
    if (previous && 'preview' in previous && previous.preview !== kept) this.forgetPreview(previous);
  }

  private forgetPreview(photo: PhotoState | null): void {
    if (photo && 'preview' in photo && photo.preview.startsWith('blob:')) {
      URL.revokeObjectURL(photo.preview);
    }
  }

  /** The problems the app can see for itself; the API checks the same rules. */
  private validate(): { ok: boolean; errors: FieldErrors; budget: number | null } {
    const errors: FieldErrors = {};
    const title = this.title().trim().replace(/\s+/g, ' ');
    if (title.length < TITLE_MIN) errors.title = this.m.ask.errors.title;

    let budget: number | null = null;
    const typed = this.budget();
    if (typed !== null && typed.trim() !== '') {
      const digits = typed.replace(/[\s,₹]/g, '');
      budget = /^\d+$/.test(digits) ? Number(digits) : NaN;
      if (!Number.isSafeInteger(budget) || budget < 1 || budget > BUDGET_MAX) {
        errors.budget = this.m.ask.errors.budget;
      }
    }
    return { ok: Object.keys(errors).length === 0, errors, budget };
  }

  private serverErrors(error: unknown): FieldErrors {
    const kind = apiErrorKind(error);
    if (kind === 'network') {
      this.waitingForConnection = true;
      return { form: this.m.ask.errors.offline };
    }
    if (kind === 'rate-limited') {
      return { form: this.m.ask.errors.tooMany(errorNumber(error, 'retryAfterSeconds') ?? 3600) };
    }
    if (error instanceof ApiError && kind === 'invalid' && error.issues.length > 0) {
      const offensive = errorCode(error) === 'content_not_allowed';
      const errors: FieldErrors = {};
      for (const issue of error.issues) {
        if (issue.path === 'title') {
          errors.title = offensive ? this.m.ask.errors.offensive : this.m.ask.errors.title;
        } else if (issue.path === 'body') errors.body = this.m.ask.errors.offensive;
        else if (issue.path === 'localityId') errors.localityId = this.m.ask.errors.area;
        else if (issue.path === 'categoryId') errors.categoryId = this.m.ask.errors.category;
        else if (issue.path === 'budgetInr') errors.budget = this.m.ask.errors.budget;
        else if (issue.path === 'photoId') {
          errors.photo = this.m.photo.errors.failed;
          this.replacePhoto(null);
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

function isUntouched(draft: AskDraft): boolean {
  return (
    !draft.title.trim() &&
    !draft.body.trim() &&
    draft.categoryId === undefined &&
    !draft.area &&
    draft.budget === null &&
    !draft.photo
  );
}
