import { Component, input } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';

/**
 * An empty screen or section: says what's missing and invites the next step.
 * Put action buttons inside the element.
 */
@Component({
  selector: 'wi-empty-state',
  imports: [IonIcon],
  template: `
    <ion-icon class="icon" [name]="icon()" aria-hidden="true" />
    <h2 class="heading">{{ heading() }}</h2>
    @if (message(); as message) {
      <p class="message">{{ message }}</p>
    }
    <div class="actions"><ng-content /></div>
  `,
  styleUrl: './state.scss',
})
export class EmptyState {
  readonly icon = input.required<string>();
  readonly heading = input.required<string>();
  readonly message = input<string>();
}
