import { Component, inject } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';

/** My requests, my suggestions and notifications. Filled in by FEED-02 (S10). */
@Component({
  selector: 'wi-activity-page',
  imports: [EmptyState, IonContent, IonHeader, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.activity.title }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <wi-empty-state
        icon="file-tray-outline"
        [heading]="m.activity.emptyTitle"
        [message]="m.activity.emptyMessage"
      />
    </ion-content>
  `,
})
export class ActivityPage {
  protected readonly m = inject(MESSAGES);
}
