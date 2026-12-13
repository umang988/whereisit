import { Component, inject } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import type { MeDto } from '@whereisit/shared-models';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { ProfileForm } from './profile-form';
import { ProfilePhoto } from './profile-photo';

/** Photo, name, home area and time in the city (AUTH-03). */
@Component({
  selector: 'wi-edit-profile-page',
  imports: [
    IonBackButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonTitle,
    IonToolbar,
    ProfileForm,
    ProfilePhoto,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/profile" [text]="m.common.back" />
        </ion-buttons>
        <ion-title role="heading" aria-level="1">{{ m.editProfile.title }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (session.user(); as user) {
        <wi-profile-photo />
        <wi-profile-form
          [user]="user"
          [submitLabel]="m.profileForm.save"
          (saved)="saved($event)"
        />
      }
    </ion-content>
  `,
})
export class EditProfilePage {
  protected readonly m = inject(MESSAGES);
  protected readonly session = inject(Session);
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);

  protected async saved(user: MeDto): Promise<void> {
    this.session.updateUser(user);
    const toast = await this.toasts.create({
      message: this.m.profileForm.saved,
      duration: 2500,
      position: 'bottom',
      positionAnchor: 'tab-bar', // above the tabs, not over them
    });
    await toast.present();
    await this.nav.navigateBack('/profile');
  }
}
