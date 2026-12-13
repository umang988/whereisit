import { Component, computed, inject, input } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { MESSAGES, TERMS_VERSION } from '../i18n/messages';

export type LegalDocument = 'terms' | 'guidelines';

/**
 * The terms of use or the community guidelines (MOD-05). A page at `/terms`
 * and `/guidelines`, and a modal over the sign-in screen, which links to both.
 */
@Component({
  selector: 'wi-legal-page',
  imports: [IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          @if (inModal()) {
            <ion-button (click)="close()">{{ m.common.close }}</ion-button>
          } @else {
            <ion-back-button defaultHref="/profile" [text]="m.common.back" />
          }
        </ion-buttons>
        <ion-title role="heading" aria-level="1">{{ content().title }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="notice">{{ m.legal.draftNotice }}</p>
      @for (section of content().sections; track section.heading) {
        <h2>{{ section.heading }}</h2>
        <p>{{ section.body }}</p>
      }
      <p class="updated">{{ m.legal.updated(updated) }}</p>
    </ion-content>
  `,
  styles: `
    .notice {
      margin: 0 0 var(--wi-space-4);
      padding: var(--wi-space-3);
      border-radius: var(--wi-radius-sm);
      background: var(--wi-color-surface-business);
      color: var(--wi-color-text);
    }
    h2 {
      margin: var(--wi-space-6) 0 var(--wi-space-2);
      font-size: var(--wi-font-size-lg);
      font-weight: var(--wi-font-weight-bold);
    }
    p {
      margin: 0;
      line-height: var(--wi-line-height-body);
    }
    .updated {
      margin-top: var(--wi-space-8);
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
    }
  `,
})
export class LegalPage {
  protected readonly m = inject(MESSAGES);
  private readonly modals = inject(ModalController);

  /** From the route's data or the modal's props. */
  readonly doc = input<LegalDocument>('terms');
  readonly inModal = input(false);

  protected readonly content = computed(() => this.m.legal[this.doc()]);
  protected readonly updated = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${TERMS_VERSION}T00:00:00Z`));

  protected close(): void {
    void this.modals.dismiss();
  }
}
