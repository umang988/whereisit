import { Component, inject } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import type { MeDto } from '@whereisit/shared-models';
import { AreaStore } from '../area/area-store';
import { MESSAGES } from '../i18n/messages';
import { ProfileForm } from '../profile/profile-form';
import { Session } from './session';

/**
 * Asks for a name before the first post, for people who closed the welcome
 * step at sign-in: others see the name with every request.
 */
@Component({
  selector: 'wi-name-step-modal',
  imports: [IonButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, ProfileForm],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="close()">{{ m.common.cancel }}</ion-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">{{ m.welcome.nameTitle }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="intro">{{ m.welcome.intro }}</p>
      @if (session.user(); as user) {
        <wi-profile-form
          [user]="user"
          [defaultArea]="area()"
          [submitLabel]="m.welcome.continue"
          (saved)="saved($event)"
        />
      }
    </ion-content>
  `,
  styles: `
    .intro {
      margin: 0 0 var(--wi-space-4);
      color: var(--wi-color-text-muted);
    }
  `,
})
export class NameStepModal {
  protected readonly m = inject(MESSAGES);
  protected readonly session = inject(Session);
  protected readonly area = inject(AreaStore).area;
  private readonly modals = inject(ModalController);

  protected close(): void {
    void this.modals.dismiss(null, 'cancel');
  }

  protected saved(user: MeDto): void {
    this.session.updateUser(user);
    void this.modals.dismiss(user, 'saved');
  }
}
