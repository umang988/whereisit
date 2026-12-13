import { Component, computed, inject } from '@angular/core';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { AreaStore } from '../area/area-store';
import { MESSAGES } from '../i18n/messages';

/** Reputation, preferences, settings and account. For now: the area, and what the app is. */
@Component({
  selector: 'wi-profile-page',
  imports: [IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.profile.title }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list inset>
        <ion-item button [detail]="true" (click)="changeArea()">
          <ion-icon slot="start" name="location-outline" aria-hidden="true" />
          <ion-label>
            <h2>{{ m.profile.yourArea }}</h2>
            <p>{{ areaName() }}</p>
          </ion-label>
        </ion-item>
      </ion-list>
      <p class="about">{{ m.profile.about }}</p>
    </ion-content>
  `,
  styles: `
    .about {
      margin: var(--wi-space-6) var(--wi-space-4);
      color: var(--wi-color-text-muted);
    }
  `,
})
export class ProfilePage {
  protected readonly m = inject(MESSAGES);
  private readonly area = inject(AreaStore).area;
  private readonly nav = inject(NavController);

  protected readonly areaName = computed(() => {
    const area = this.area();
    return area ? this.m.area.name(area.locality.name, area.city.name) : '';
  });

  protected changeArea(): void {
    void this.nav.navigateForward(['/area'], { queryParams: { next: '/profile' } });
  }
}
