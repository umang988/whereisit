import { Component, computed, inject, input, output } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { apiErrorKind } from '@whereisit/api-client';
import { MESSAGES } from '../i18n/messages';

/**
 * A failed load: what happened and how to fix it, with a retry.
 * Being offline gets its own wording, because the fix is different.
 */
@Component({
  selector: 'wi-error-state',
  imports: [IonButton, IonIcon],
  template: `
    <div role="alert">
      <ion-icon
        class="icon"
        [name]="offline() ? 'cloud-offline-outline' : 'alert-circle-outline'"
        aria-hidden="true"
      />
      <h2 class="heading">{{ copy().title }}</h2>
      <p class="message">{{ copy().message }}</p>
    </div>
    <div class="actions">
      <ion-button fill="outline" (click)="retry.emit()">{{ m.common.retry }}</ion-button>
    </div>
  `,
  styleUrl: './state.scss',
})
export class ErrorState {
  protected readonly m = inject(MESSAGES);

  /** The error from the failed load, usually a resource's `error()`. */
  readonly error = input<unknown>();
  readonly retry = output<void>();

  protected readonly offline = computed(() => apiErrorKind(this.error()) === 'network');
  protected readonly copy = computed(() =>
    this.offline() ? this.m.errors.network : this.m.errors.server,
  );
}
