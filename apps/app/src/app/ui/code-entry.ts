import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { MESSAGES } from '../i18n/messages';

/**
 * A 6-digit code from email or WhatsApp. One field (not six boxes) so paste,
 * autofill (`autocomplete="one-time-code"`) and screen readers work (WCAG
 * 3.3.8). Anything that isn't a digit is dropped, so "123 456" or a pasted
 * "Your code is 123456" both work, and six digits submit on their own.
 */
@Component({
  selector: 'wi-code-entry',
  imports: [IonButton, IonInput, IonSpinner],
  template: `
    <ion-input
      class="code"
      [label]="m.code.label"
      labelPlacement="stacked"
      fill="outline"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      [value]="code()"
      [attr.aria-invalid]="error() ? 'true' : null"
      (ionInput)="onInput($event.detail.value)"
      (keyup.enter)="submit()"
    />
    <p class="field-error" role="alert">{{ error() }}</p>
    <ion-button class="submit" expand="block" [disabled]="busy()" (click)="submit()">
      @if (busy()) {
        <ion-spinner slot="start" name="crescent" aria-hidden="true" />
        {{ m.code.checking }}
      } @else {
        {{ m.code.submit }}
      }
    </ion-button>
    <div class="resend">
      @if (secondsLeft() > 0) {
        <p class="muted">{{ m.code.resendIn(secondsLeft()) }}</p>
      } @else {
        <ion-button fill="clear" [disabled]="busy()" (click)="resend.emit()">
          {{ m.code.resend }}
        </ion-button>
      }
    </div>
  `,
  styles: `
    .code {
      --padding-start: var(--wi-space-4);
      font-size: var(--wi-font-size-xl);
    }
    .field-error {
      margin: var(--wi-space-2) 0 0;
      color: var(--wi-color-danger);
      font-size: var(--wi-font-size-sm);
    }
    .field-error:empty {
      margin: 0;
    }
    .submit {
      margin-top: var(--wi-space-4);
      min-height: var(--wi-touch-target);
    }
    .resend {
      display: flex;
      justify-content: center;
      min-height: var(--wi-touch-target);
      align-items: center;
    }
    .muted {
      margin: 0;
      color: var(--wi-color-text-muted);
    }
  `,
})
export class CodeEntry {
  protected readonly m = inject(MESSAGES);

  readonly busy = input(false);
  /** Why the last code failed; empty when it didn't. */
  readonly error = input('');
  /** When the latest code was sent (ms since epoch). A new value restarts the countdown. */
  readonly sentAt = input.required<number>();
  readonly resendAfterSeconds = input.required<number>();

  readonly submitCode = output<string>();
  readonly resend = output<void>();
  /** Typing again clears the error shown for the previous try. */
  readonly edited = output<void>();

  protected readonly code = signal('');
  private readonly now = signal(Date.now());
  protected readonly secondsLeft = computed(() =>
    Math.max(0, Math.ceil((this.sentAt() + this.resendAfterSeconds() * 1000 - this.now()) / 1000)),
  );

  private readonly field = viewChild.required(IonInput, { read: ElementRef });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    // A new code: start again with an empty field and the countdown.
    effect(() => {
      this.sentAt();
      this.now.set(Date.now());
      this.code.set('');
    });
    afterNextRender(() => void this.focusField());
  }

  /** Ionic builds its native input after Angular renders: wait for it, then focus. */
  private async focusField(): Promise<void> {
    const host = this.field().nativeElement as HTMLElement & {
      componentOnReady?: () => Promise<unknown>;
      setFocus?: () => Promise<void>;
    };
    await host.componentOnReady?.();
    await host.setFocus?.();
  }

  protected onInput(value: string | null | undefined): void {
    const digits = extractCode(value ?? '');
    this.code.set(digits);
    this.edited.emit();
    if (digits.length === 6 && !this.busy()) this.submitCode.emit(digits);
  }

  protected submit(): void {
    if (this.busy()) return;
    this.submitCode.emit(this.code());
  }
}

/**
 * The code in what was typed or pasted: a run of six digits (also "123 456" or
 * "123-456") inside a longer message, else the first six digits typed so far.
 */
export function extractCode(raw: string): string {
  const inMessage = raw.match(/(?<!\d)\d{3}[\s-]?\d{3}(?!\d)/);
  if (inMessage && raw.replace(/\D/g, '').length > 6) return inMessage[0].replace(/\D/g, '');
  return raw.replace(/\D/g, '').slice(0, 6);
}
