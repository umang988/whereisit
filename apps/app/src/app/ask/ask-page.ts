import { Component, computed, inject } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { AreaStore } from '../area/area-store';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';

/**
 * Post a request. The form arrives with ASK-01 (S05); browsing it needs no
 * account, and sign-in is asked for only when posting.
 */
@Component({
  selector: 'wi-ask-page',
  imports: [EmptyState, IonContent, IonHeader, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.ask.title }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <wi-empty-state
        icon="megaphone-outline"
        [heading]="heading()"
        [message]="m.ask.placeholderMessage"
      />
    </ion-content>
  `,
})
export class AskPage {
  protected readonly m = inject(MESSAGES);
  private readonly area = inject(AreaStore).area;

  protected readonly heading = computed(() =>
    this.m.ask.placeholderTitle(this.area()?.locality.name ?? ''),
  );
}
