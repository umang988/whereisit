import { Component, inject, signal } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { apiErrorKind, UsersApi } from '@whereisit/api-client';
import { firstValueFrom } from 'rxjs';
import { appSettings } from '../app-settings';
import { MESSAGES } from '../i18n/messages';
import { CodeEntry } from '../ui/code-entry';
import { commonErrorMessage, errorCode, errorNumber } from '../ui/error-message';
import { Session } from './session';

/**
 * The 10 digits of an Indian mobile number as typed or pasted: spaces and
 * dashes dropped, and a leading +91, 91 or 0 removed. Null if it isn't one.
 * The API applies the same rule (`indianMobileSchema`).
 */
export function indianMobileDigits(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, '').replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** `9876543210` as `98765 43210`, the way Indian numbers are written. */
function spaced(digits: string): string {
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * The one-time phone check (AUTH-08), asked at the first suggestion, vote or
 * confirmation. A WhatsApp code to a +91 number. Dismissed with role
 * `verified`, or `cancel`.
 */
@Component({
  selector: 'wi-phone-check-modal',
  imports: [
    CodeEntry,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title role="heading" aria-level="1">{{ m.phone.title }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">{{ m.common.close }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (step() === 'number') {
        <p class="intro">{{ m.phone.intro }}</p>
        <p class="intro strong">{{ m.phone.private }}</p>
        <form (submit)="$event.preventDefault(); send()" novalidate>
          <ion-input
            type="tel"
            inputmode="tel"
            autocomplete="tel-national"
            [label]="m.phone.label"
            labelPlacement="stacked"
            fill="outline"
            [helperText]="m.phone.help"
            [value]="number()"
            [attr.aria-invalid]="error() ? 'true' : null"
            (ionInput)="number.set($event.detail.value ?? ''); error.set('')"
          >
            <span slot="start" class="prefix" aria-hidden="true">{{ m.phone.prefix }}</span>
          </ion-input>
          <p class="field-error" role="alert">{{ error() }}</p>
          @if (taken()) {
            <p class="help">{{ m.phone.errors.takenHelp }}</p>
            <ion-button class="support" fill="outline" expand="block" [href]="supportLink">
              {{ m.phone.errors.contactSupport }}
            </ion-button>
          }
          <ion-button class="send" type="submit" expand="block" [disabled]="busy()">
            @if (busy()) {
              <ion-spinner slot="start" name="crescent" aria-hidden="true" />
              {{ m.phone.sending }}
            } @else {
              {{ m.phone.send }}
            }
          </ion-button>
        </form>
      } @else {
        <h2 class="step-heading">{{ m.phone.code.title }}</h2>
        <p class="intro">{{ m.phone.code.sentTo(spacedNumber()) }}</p>
        <wi-code-entry
          [busy]="busy()"
          [error]="error()"
          [sentAt]="sentAt()"
          [resendAfterSeconds]="resendAfter()"
          (submitCode)="verify($event)"
          (resend)="send()"
          (edited)="error.set('')"
        />
        <p class="notice" role="status">{{ notice() }}</p>
        <ion-button class="back" fill="clear" expand="block" (click)="differentNumber()">
          {{ m.phone.code.differentNumber }}
        </ion-button>
      }
    </ion-content>
  `,
  styles: `
    .intro {
      margin: 0 0 var(--wi-space-4);
      line-height: var(--wi-line-height-body);
    }
    .strong {
      font-weight: var(--wi-font-weight-medium);
    }
    .step-heading {
      margin: 0 0 var(--wi-space-2);
      font-size: var(--wi-font-size-xl);
      font-weight: var(--wi-font-weight-bold);
    }
    .prefix {
      margin-inline-end: var(--wi-space-2);
      font-weight: var(--wi-font-weight-medium);
    }
    .field-error {
      margin: var(--wi-space-2) 0 0;
      color: var(--wi-color-danger);
      font-size: var(--wi-font-size-sm);
    }
    .field-error:empty {
      margin: 0;
    }
    .help {
      margin: var(--wi-space-2) 0;
    }
    .send,
    .support,
    .back {
      margin-top: var(--wi-space-4);
      min-height: var(--wi-touch-target);
    }
    .notice {
      margin: var(--wi-space-2) 0 0;
      text-align: center;
    }
    .notice:empty {
      margin: 0;
    }
  `,
})
export class PhoneCheckModal {
  protected readonly m = inject(MESSAGES);
  private readonly usersApi = inject(UsersApi);
  private readonly session = inject(Session);
  private readonly modals = inject(ModalController);

  protected readonly step = signal<'number' | 'code'>('number');
  protected readonly number = signal('');
  protected readonly spacedNumber = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly taken = signal(false);
  protected readonly sentAt = signal(0);
  protected readonly resendAfter = signal(45);
  protected readonly supportLink = `mailto:${appSettings.supportEmail}`;

  /** The E.164 number the code went to. */
  private phone = '';

  protected close(): void {
    void this.modals.dismiss(null, this.session.user()?.phone ? 'verified' : 'cancel');
  }

  /** Sends a code; from the number step, or "Resend" on the code step. */
  protected async send(): Promise<void> {
    if (this.busy()) return;
    const resending = this.step() === 'code';
    const digits = resending ? this.phone.slice(3) : indianMobileDigits(this.number());
    if (!digits) {
      this.error.set(this.m.phone.errors.number);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.taken.set(false);
    try {
      const sent = await firstValueFrom(this.usersApi.startPhoneCheck({ phone: `+91${digits}` }));
      this.phone = `+91${digits}`;
      this.spacedNumber.set(spaced(digits));
      this.resendAfter.set(sent.resendAfterSeconds);
      this.sentAt.set(Date.now());
      this.notice.set(resending ? this.m.code.resent : '');
      this.step.set('code');
    } catch (error) {
      if (errorCode(error) === 'phone_already_verified') {
        await this.alreadyVerified();
        return;
      }
      this.error.set(
        errorCode(error) === 'whatsapp_not_sent'
          ? this.m.phone.errors.notSent
          : apiErrorKind(error) === 'invalid'
            ? this.m.phone.errors.number
            : commonErrorMessage(error, this.m),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async verify(code: string): Promise<void> {
    if (this.busy()) return;
    if (code.length !== 6) {
      this.error.set(this.m.code.errors.incomplete);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const user = await firstValueFrom(this.usersApi.verifyPhone({ phone: this.phone, code }));
      this.session.updateUser(user);
      await this.modals.dismiss(user, 'verified');
    } catch (error) {
      switch (errorCode(error)) {
        case 'phone_taken':
          // Back to the number, with the explanation and a way to reach support.
          this.step.set('number');
          this.taken.set(true);
          this.error.set(this.m.phone.errors.taken);
          break;
        case 'phone_already_verified':
          await this.alreadyVerified();
          break;
        case 'code_wrong':
          this.error.set(this.m.code.errors.wrong(errorNumber(error, 'attemptsLeft') ?? 1));
          break;
        case 'code_expired':
          this.error.set(this.m.code.errors.expired);
          break;
        case 'code_attempts_used':
          this.error.set(this.m.code.errors.attemptsUsed);
          break;
        default:
          this.error.set(commonErrorMessage(error, this.m));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected differentNumber(): void {
    this.error.set('');
    this.notice.set('');
    this.step.set('number');
  }

  /** Verified on another device meanwhile: pick that up and carry on. */
  private async alreadyVerified(): Promise<void> {
    try {
      const user = await firstValueFrom(this.usersApi.me());
      this.session.updateUser(user);
      if (user.phone) {
        await this.modals.dismiss(user, 'verified');
        return;
      }
    } catch {
      // Fall through to the message.
    }
    this.error.set(this.m.phone.errors.alreadyVerified);
  }
}
