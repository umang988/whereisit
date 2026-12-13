import { Component, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTabBar } from '@ionic/angular/ion-tab-bar';
import { IonTabButton } from '@ionic/angular/ion-tab-button';
import { IonTabs } from '@ionic/angular/ion-tabs';
import { MESSAGES } from '../i18n/messages';
import { KeyboardState } from '../ui/keyboard-state';

/** The five bottom tabs (docs/design/UX.md §2). Ask sits in the centre and stands out. */
@Component({
  selector: 'wi-tabs-page',
  imports: [IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <ion-tab-bar
        id="tab-bar"
        slot="bottom"
        [class.keyboard-open]="keyboardOpen()"
        [attr.aria-label]="m.tabs.label"
      >
        <ion-tab-button tab="home">
          <ion-icon name="home-outline" aria-hidden="true" />
          <ion-label>{{ m.tabs.home }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="explore">
          <ion-icon name="search-outline" aria-hidden="true" />
          <ion-label>{{ m.tabs.explore }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="ask" class="ask">
          <span class="ask-icon"><ion-icon name="add" aria-hidden="true" /></span>
          <ion-label>{{ m.tabs.ask }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="activity">
          <ion-icon name="notifications-outline" aria-hidden="true" />
          <ion-label>{{ m.tabs.activity }}</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="profile">
          <ion-icon name="person-circle-outline" aria-hidden="true" />
          <ion-label>{{ m.tabs.profile }}</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  styles: `
    /* While typing, the form gets the screen; the tabs come back with the keyboard gone. */
    ion-tab-bar.keyboard-open {
      display: none !important;
    }
    ion-tab-button {
      min-height: var(--wi-touch-target);
    }
    .ask-icon {
      display: grid;
      place-items: center;
      width: 48px;
      height: 28px;
      margin-top: 4px;
      border-radius: var(--wi-radius-pill);
      background: var(--ion-color-primary);
      color: var(--ion-color-primary-contrast);
      font-size: 24px;
    }
    .ask ion-label {
      font-weight: var(--wi-font-weight-bold);
    }
  `,
})
export class TabsPage {
  protected readonly m = inject(MESSAGES);
  protected readonly keyboardOpen = inject(KeyboardState).open;
}
