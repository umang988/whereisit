import { Component, computed, inject, input } from '@angular/core';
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
import { apiErrorKind, RequestsApi } from '@whereisit/api-client';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { Avatar } from '../ui/avatar';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * One request as anyone sees it (ASK-01), docs/design/UX.md §3. Suggestions
 * arrive with S06; until then the section says none have come in.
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
    IonHeader,
    IonIcon,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
  ],
  templateUrl: './request-detail-page.html',
  styleUrl: './request-detail-page.scss',
})
export class RequestDetailPage {
  protected readonly m = inject(MESSAGES);
  private readonly requestsApi = inject(RequestsApi);
  private readonly session = inject(Session);

  /** From the route, `/requests/:id`. */
  readonly id = input.required<string>();

  protected readonly request = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.requestsApi.byId(params),
  });

  protected readonly view = computed(() => {
    if (this.request.hasValue()) return 'ready';
    const error = this.request.error();
    if (!error) return 'loading';
    // A malformed id in a link is as missing as a removed request.
    const kind = apiErrorKind(error);
    return kind === 'not-found' || kind === 'invalid' ? 'not-found' : 'error';
  });

  protected readonly mine = computed(() => {
    const me = this.session.user();
    return !!me && this.request.value()?.author.id === me.id;
  });
}
