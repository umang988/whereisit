import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonListHeader } from '@ionic/angular/ion-list-header';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError } from '@whereisit/api-client';
import { AreaStore } from '../area/area-store';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { commonErrorMessage } from '../ui/error-message';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';

/**
 * The person (AUTH-03), their phone check (AUTH-08), the area they browse,
 * the terms and guidelines (MOD-05) and their account (AUTH-07). Readable
 * signed out, with a way to sign in.
 */
@Component({
  selector: 'wi-profile-page',
  imports: [
    ErrorState,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonTitle,
    IonToolbar,
    ListSkeleton,
    RouterLink,
  ],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.scss',
})
export class ProfilePage {
  protected readonly m = inject(MESSAGES);
  protected readonly session = inject(Session);
  private readonly area = inject(AreaStore).area;
  private readonly nav = inject(NavController);
  private readonly gate = inject(AuthGate);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  /** Shown when a saved session couldn't be checked offline. */
  protected readonly offline = new ApiError('network', 0, 'Session not restored offline');

  protected readonly areaName = computed(() => {
    const area = this.area();
    return area ? this.m.area.name(area.locality.name, area.city.name) : '';
  });

  protected readonly initial = computed(() => {
    const name = this.session.user()?.displayName?.trim();
    return name ? name[0].toLocaleUpperCase() : '';
  });

  protected readonly tenure = computed(() => {
    const user = this.session.user();
    const city = user?.homeArea?.city.name;
    if (!user || !city) return '';
    if (user.bornHere) return this.m.profile.bornHere(city);
    return user.inCitySince ? this.m.profile.inCitySince(city, user.inCitySince) : '';
  });

  protected readonly home = computed(() => {
    const home = this.session.user()?.homeArea;
    return home ? this.m.profile.livesIn(this.m.area.name(home.locality.name, home.city.name)) : '';
  });

  protected signIn(): void {
    void this.gate.requireSignIn('general');
  }

  protected verifyPhone(): void {
    void this.gate.requireVerifiedPhone('general');
  }

  protected edit(): void {
    void this.nav.navigateForward('/profile/edit');
  }

  protected changeArea(): void {
    void this.nav.navigateForward(['/area'], { queryParams: { next: '/profile' } });
  }

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.toast(this.m.profile.signedOutToast);
  }

  protected async signOutEverywhere(): Promise<void> {
    const copy = this.m.profile.signOutEverywhereConfirm;
    const alert = await this.alerts.create({
      header: copy.header,
      message: copy.message,
      buttons: [
        { text: this.m.common.cancel, role: 'cancel' },
        { text: copy.confirm, role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;
    try {
      await this.session.signOutEverywhere();
      await this.toast(this.m.profile.signedOutToast);
    } catch (error) {
      await this.toast(commonErrorMessage(error, this.m));
    }
  }

  private async toast(message: string): Promise<void> {
    const toast = await this.toasts.create({
      message,
      duration: 3000,
      position: 'bottom',
      positionAnchor: 'tab-bar', // above the tabs, not over them
    });
    await toast.present();
  }
}
