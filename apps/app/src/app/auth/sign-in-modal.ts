import { Component, computed, inject, input, signal } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { apiErrorKind, AuthApi } from '@whereisit/api-client';
import type { AuthSessionDto, MeDto } from '@whereisit/shared-models';
import { firstValueFrom, type Observable } from 'rxjs';
import { AreaStore } from '../area/area-store';
import { MESSAGES, TERMS_VERSION } from '../i18n/messages';
import type { LegalDocument } from '../legal/legal-page';
import { ProfileForm } from '../profile/profile-form';
import { CodeEntry } from '../ui/code-entry';
import { commonErrorMessage, errorCode, errorNumber } from '../ui/error-message';
import { Session } from './session';
import { SignInCancelled, SocialSignIn } from './social-sign-in';

/** What the person was doing when asked to sign in: it names the screen's title. */
export type SignInReason = 'post' | 'suggest' | 'vote' | 'confirm' | 'addPlace' | 'general';

type Busy = 'google' | 'apple' | 'email' | 'code' | null;

/** A plain check before asking the API, which applies the real rules. */
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sign in with Google, Apple or an email code (AUTH-02, AUTH-06), shown where
 * an action needs an account. A first sign-in ends with a short profile step.
 * Dismissed with role `signed-in`, or `cancel`.
 */
@Component({
  selector: 'wi-sign-in-modal',
  imports: [
    CodeEntry,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonSpinner,
    IonTitle,
    IonToolbar,
    ProfileForm,
  ],
  templateUrl: './sign-in-modal.html',
  styleUrl: './sign-in-modal.scss',
})
export class SignInModal {
  protected readonly m = inject(MESSAGES);
  protected readonly social = inject(SocialSignIn);
  private readonly authApi = inject(AuthApi);
  private readonly session = inject(Session);
  private readonly modals = inject(ModalController);
  protected readonly area = inject(AreaStore).area;

  readonly reason = input<SignInReason>('general');

  protected readonly step = signal<'choose' | 'code' | 'welcome'>('choose');
  protected readonly busy = signal<Busy>(null);
  protected readonly email = signal('');
  protected readonly error = signal('');
  protected readonly codeError = signal('');
  protected readonly notice = signal('');
  protected readonly sentAt = signal(0);
  protected readonly resendAfter = signal(30);
  protected readonly user = signal<MeDto | null>(null);

  protected readonly title = computed(() =>
    this.step() === 'welcome' ? this.m.welcome.title : this.m.signIn.title[this.reason()],
  );
  protected readonly hasProviders = this.social.available.google || this.social.available.apple;

  protected close(): void {
    void this.modals.dismiss(null, this.session.signedIn() ? 'signed-in' : 'cancel');
  }

  protected async withGoogle(): Promise<void> {
    await this.withProvider('google', 'Google', async () =>
      this.authApi.signInWithGoogle({
        idToken: await this.social.google(),
        termsVersion: TERMS_VERSION,
        tokenTransport: this.session.tokenTransport,
      }),
    );
  }

  protected async withApple(): Promise<void> {
    await this.withProvider('apple', 'Apple', async () =>
      this.authApi.signInWithApple({
        ...(await this.social.apple()),
        termsVersion: TERMS_VERSION,
        tokenTransport: this.session.tokenTransport,
      }),
    );
  }

  protected async sendCode(): Promise<void> {
    if (this.busy()) return;
    const email = this.email().trim();
    if (!LOOKS_LIKE_EMAIL.test(email)) {
      this.error.set(this.m.signIn.errors.email);
      return;
    }
    this.busy.set('email');
    this.error.set('');
    try {
      const sent = await firstValueFrom(this.authApi.startEmailSignIn({ email }));
      this.email.set(email);
      this.codeSent(sent.resendAfterSeconds);
      this.notice.set('');
      this.step.set('code');
    } catch (error) {
      this.error.set(this.sendError(error));
    } finally {
      this.busy.set(null);
    }
  }

  protected async resend(): Promise<void> {
    if (this.busy()) return;
    this.busy.set('code');
    this.codeError.set('');
    try {
      const sent = await firstValueFrom(this.authApi.startEmailSignIn({ email: this.email() }));
      this.codeSent(sent.resendAfterSeconds);
      this.notice.set(this.m.code.resent);
    } catch (error) {
      this.codeError.set(this.sendError(error));
    } finally {
      this.busy.set(null);
    }
  }

  protected async verify(code: string): Promise<void> {
    if (this.busy()) return;
    if (code.length !== 6) {
      this.codeError.set(this.m.code.errors.incomplete);
      return;
    }
    this.busy.set('code');
    this.codeError.set('');
    this.notice.set('');
    try {
      const session = await firstValueFrom(
        this.authApi.verifyEmailCode({
          email: this.email(),
          code,
          termsVersion: TERMS_VERSION,
          tokenTransport: this.session.tokenTransport,
        }),
      );
      await this.signedIn(session);
    } catch (error) {
      this.codeError.set(this.codeErrorMessage(error));
    } finally {
      this.busy.set(null);
    }
  }

  protected differentEmail(): void {
    this.codeError.set('');
    this.notice.set('');
    this.step.set('choose');
  }

  protected welcomed(user: MeDto): void {
    this.session.updateUser(user);
    void this.modals.dismiss(user, 'signed-in');
  }

  protected async openLegal(event: Event, doc: LegalDocument): Promise<void> {
    event.preventDefault();
    const { LegalPage } = await import('../legal/legal-page');
    const modal = await this.modals.create({
      component: LegalPage,
      componentProps: { doc, inModal: true },
    });
    await modal.present();
  }

  private async withProvider(
    busy: 'google' | 'apple',
    provider: string,
    signIn: () => Promise<Observable<AuthSessionDto>>,
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(busy);
    this.error.set('');
    try {
      await this.signedIn(await firstValueFrom(await signIn()));
    } catch (error) {
      // Closing Google's or Apple's sheet isn't an error: stay here, say nothing.
      if (!(error instanceof SignInCancelled)) this.error.set(this.providerError(error, provider));
    } finally {
      this.busy.set(null);
    }
  }

  private async signedIn(session: AuthSessionDto): Promise<void> {
    await this.session.establish(session);
    if (session.isNewUser || !session.user.displayName) {
      this.user.set(session.user);
      this.step.set('welcome');
    } else {
      await this.modals.dismiss(session.user, 'signed-in');
    }
  }

  private codeSent(resendAfterSeconds: number): void {
    this.resendAfter.set(resendAfterSeconds);
    this.sentAt.set(Date.now());
  }

  private sendError(error: unknown): string {
    if (errorCode(error) === 'email_not_sent') return this.m.signIn.errors.notSent;
    if (apiErrorKind(error) === 'invalid') return this.m.signIn.errors.email;
    return commonErrorMessage(error, this.m);
  }

  private codeErrorMessage(error: unknown): string {
    switch (errorCode(error)) {
      case 'code_wrong':
        return this.m.code.errors.wrong(errorNumber(error, 'attemptsLeft') ?? 1);
      case 'code_expired':
        return this.m.code.errors.expired;
      case 'code_attempts_used':
        return this.m.code.errors.attemptsUsed;
      default:
        return apiErrorKind(error) === 'invalid'
          ? this.m.code.errors.incomplete
          : commonErrorMessage(error, this.m);
    }
  }

  private providerError(error: unknown, provider: string): string {
    const code = errorCode(error);
    if (code === 'provider_not_configured') return this.m.signIn.errors.providerOff;
    if (code === 'id_token_invalid' || code === undefined) {
      // A plugin failure has no API code; a network failure is still worth saying as such.
      const kind = apiErrorKind(error);
      if (kind === 'network' || kind === 'rate-limited') return commonErrorMessage(error, this.m);
      return this.m.signIn.errors.provider(provider);
    }
    return commonErrorMessage(error, this.m);
  }
}
