import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { NavController } from '@ionic/angular/nav-controller';
import { MESSAGES } from '../i18n/messages';
import { AreaStore } from './area-store';

/** Shows the current area in a page header; tapping it opens the area picker. */
@Component({
  selector: 'wi-area-button',
  imports: [IonButton, IonIcon],
  template: `
    @if (name(); as name) {
      <ion-button fill="clear" (click)="change()" [attr.aria-label]="m.area.changeLabel(name)">
        <ion-icon slot="start" name="location-outline" aria-hidden="true" />
        <span class="name">{{ name }}</span>
        <ion-icon slot="end" name="chevron-down" aria-hidden="true" />
      </ion-button>
    }
  `,
  styles: `
    ion-button {
      --color: var(--wi-color-text);
      min-height: var(--wi-touch-target);
      max-width: 100%;
      text-transform: none;
      font-weight: var(--wi-font-weight-medium);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class AreaButton {
  protected readonly m = inject(MESSAGES);
  private readonly store = inject(AreaStore);
  private readonly router = inject(Router);
  private readonly nav = inject(NavController);

  protected readonly name = computed(() => {
    const area = this.store.area();
    return area ? this.m.area.name(area.locality.name, area.city.name) : null;
  });

  protected change(): void {
    void this.nav.navigateForward(['/area'], { queryParams: { next: this.router.url } });
  }
}
