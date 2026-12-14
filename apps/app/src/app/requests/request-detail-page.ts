import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { apiErrorKind, RequestsApi, SuggestionsApi } from '@whereisit/api-client';
import type { SuggestionDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { SuggestionCard } from '../suggestions/suggestion-card';
import { Avatar } from '../ui/avatar';
import { EmptyState } from '../ui/empty-state';
import { commonErrorMessage, errorCode } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * One request as anyone sees it (ASK-01), with the suggestions from locals
 * ranked best first and their trust lines (ANS-01..04, REP-02),
 * docs/design/UX.md §3. Everyone but the asker can suggest a place.
 */
@Component({
  selector: 'wi-request-detail-page',
  imports: [
    Avatar,
    EmptyState,
    ErrorState,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
    SuggestionCard,
  ],
  templateUrl: './request-detail-page.html',
  styleUrl: './request-detail-page.scss',
})
export class RequestDetailPage {
  protected readonly m = inject(MESSAGES);
  private readonly requestsApi = inject(RequestsApi);
  private readonly suggestionsApi = inject(SuggestionsApi);
  private readonly session = inject(Session);
  private readonly gate = inject(AuthGate);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);

  /** From the route, `/requests/:id`. */
  readonly id = input.required<string>();

  protected readonly request = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.requestsApi.byId(params),
  });

  protected readonly suggestions = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.suggestionsApi.forRequest(params),
  });

  /** Reading `value()` of a failed resource throws. */
  protected readonly list = computed(() => (this.suggestions.hasValue() ? this.suggestions.value() : null));

  /** Suggestions with a Helpful change on its way. */
  private readonly voting = signal<ReadonlySet<string>>(new Set());
  private entered = false;

  protected readonly view = computed(() => {
    if (this.request.hasValue()) return 'ready';
    const error = this.request.error();
    if (!error) return 'loading';
    // A malformed id in a link is as missing as a removed request.
    const kind = apiErrorKind(error);
    return kind === 'not-found' || kind === 'invalid' ? 'not-found' : 'error';
  });

  protected readonly me = computed(() => this.session.user()?.id ?? null);

  protected readonly mine = computed(() => {
    const me = this.me();
    return !!me && this.request.hasValue() && this.request.value().author.id === me;
  });

  /** Anyone but the asker can suggest, while the request is still taking suggestions. */
  protected readonly canSuggest = computed(() => {
    if (!this.request.hasValue() || this.mine()) return false;
    return ['open', 'answered'].includes(this.request.value().status);
  });

  protected readonly count = computed(() => {
    const list = this.list();
    if (list) return list.length;
    return this.request.hasValue() ? this.request.value().suggestionsCount : 0;
  });

  /** Back from suggesting: show the new suggestion. */
  ionViewWillEnter(): void {
    if (this.entered) this.suggestions.reload();
    this.entered = true;
  }

  protected suggest(): void {
    void this.nav.navigateForward(['/requests', this.id(), 'suggest']);
  }

  /**
   * Marks a suggestion helpful, or takes it back (ANS-04). Asks for sign-in and
   * the phone check first if needed, then shows the change at once and puts it
   * back if the API refuses.
   */
  protected async toggleHelpful(suggestion: SuggestionDto): Promise<void> {
    if (this.voting().has(suggestion.id)) return;
    const wasSignedIn = this.session.signedIn();
    if (!(await this.gate.requireVerifiedPhone('vote'))) return;
    let current = this.list()?.find((s) => s.id === suggestion.id) ?? suggestion;
    if (!wasSignedIn) {
      // Signed in just now: read the list again with their earlier marks, then
      // carry on marking it, unless it is marked already or turns out to be theirs.
      try {
        const fresh = await firstValueFrom(this.suggestionsApi.forRequest(this.id()));
        this.suggestions.set(fresh);
        current = fresh.find((s) => s.id === suggestion.id) ?? current;
      } catch {
        // Carry on with what is on screen; the API has the final say.
      }
      if (current.helpfulByViewer || current.author.id === this.me()) return;
    }
    const helpful = !current.helpfulByViewer;
    this.voting.update((ids) => new Set(ids).add(current.id));
    this.patch(current.id, {
      helpfulByViewer: helpful,
      helpfulCount: Math.max(0, current.helpfulCount + (helpful ? 1 : -1)),
    });
    try {
      const result = await firstValueFrom(
        helpful
          ? this.suggestionsApi.markHelpful(current.id)
          : this.suggestionsApi.unmarkHelpful(current.id),
      );
      this.patch(current.id, result);
    } catch (error) {
      this.patch(current.id, {
        helpfulByViewer: current.helpfulByViewer,
        helpfulCount: current.helpfulCount,
      });
      const message =
        errorCode(error) === 'own_suggestion' || apiErrorKind(error) === 'server'
          ? this.m.suggestion.voteFailed
          : commonErrorMessage(error, this.m);
      await this.toast(message);
    } finally {
      this.voting.update((ids) => {
        const next = new Set(ids);
        next.delete(current.id);
        return next;
      });
    }
  }

  private patch(id: string, change: Partial<SuggestionDto>): void {
    if (!this.suggestions.hasValue()) return;
    this.suggestions.update((list) => list?.map((s) => (s.id === id ? { ...s, ...change } : s)));
  }

  private async toast(message: string): Promise<void> {
    const toast = await this.toasts.create({ message, duration: 3000, position: 'bottom' });
    await toast.present();
  }
}
