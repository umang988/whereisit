import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { AreaButton } from '../area/area-button';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';

/** "Can you help?": open requests nearby. The feed itself arrives with FEED-01 (S07). */
@Component({
  selector: 'wi-home-page',
  imports: [AreaButton, EmptyState, IonButton, IonContent, IonHeader, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.home.title }}</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <wi-area-button />
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <wi-empty-state
        icon="chatbubbles-outline"
        [heading]="m.home.emptyTitle"
        [message]="m.home.emptyMessage"
      >
        <ion-button (click)="ask()">{{ m.home.ask }}</ion-button>
        <ion-button fill="outline" (click)="changeArea()">{{ m.home.changeArea }}</ion-button>
      </wi-empty-state>
    </ion-content>
  `,
})
export class HomePage {
  protected readonly m = inject(MESSAGES);
  private readonly nav = inject(NavController);
  private readonly router = inject(Router);

  protected ask(): void {
    void this.router.navigateByUrl('/ask');
  }

  protected changeArea(): void {
    void this.nav.navigateForward(['/area'], { queryParams: { next: '/home' } });
  }
}
