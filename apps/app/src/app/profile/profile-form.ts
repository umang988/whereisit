import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { ModalController } from '@ionic/angular/modal-controller';
import { ApiError, UsersApi } from '@whereisit/api-client';
import type { AreaDto, MeDto } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { MESSAGES } from '../i18n/messages';
import { commonErrorMessage } from '../ui/error-message';

type Tenure = 'not-said' | 'moved' | 'born-here';
type FieldErrors = Partial<Record<'displayName' | 'homeLocalityId' | 'inCitySince' | 'form', string>>;

/**
 * Name, home area and time in the city (AUTH-03). Used on the first-sign-in
 * step and on Edit profile. Saves the whole profile at once.
 */
@Component({
  selector: 'wi-profile-form',
  imports: [
    IonButton,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSelect,
    IonSelectOption,
    IonSpinner,
  ],
  template: `
    <form (submit)="$event.preventDefault(); save()" novalidate>
      <ion-input
        class="name"
        [label]="m.profileForm.name"
        labelPlacement="stacked"
        fill="outline"
        autocomplete="name"
        autocapitalize="words"
        [maxlength]="60"
        [helperText]="m.profileForm.nameHelp"
        [value]="name()"
        [attr.aria-invalid]="errors().displayName ? 'true' : null"
        (ionInput)="name.set($event.detail.value ?? '')"
      />
      <p class="field-error" role="alert">{{ errors().displayName }}</p>

      <ion-list class="area" lines="none">
        <ion-item
          button
          [detail]="true"
          [attr.aria-label]="homeAreaLabel()"
          (click)="chooseHomeArea()"
        >
          <ion-label>
            <h2>{{ m.profileForm.homeArea }}</h2>
            <p>{{ homeAreaName() }}</p>
          </ion-label>
        </ion-item>
      </ion-list>
      <p class="help">{{ m.profileForm.homeAreaHelp }}</p>
      <p class="field-error" role="alert">{{ errors().homeLocalityId }}</p>

      @if (homeArea(); as area) {
        <ion-radio-group
          [value]="tenure()"
          (ionChange)="tenureChanged($event)"
          [attr.aria-labelledby]="'tenure-heading'"
        >
          <h2 id="tenure-heading" class="question">{{ m.profileForm.tenure(area.city.name) }}</h2>
          <ion-radio value="moved" labelPlacement="end" justify="start">
            {{ m.profileForm.moved }}
          </ion-radio>
          @if (tenure() === 'moved') {
            <div class="since" role="group" [attr.aria-label]="m.profileForm.since">
              <ion-select
                [label]="m.profileForm.month"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                [value]="month()"
                (ionChange)="month.set($event.detail.value)"
              >
                @for (name of m.profileForm.months; track $index) {
                  <ion-select-option [value]="$index + 1">{{ name }}</ion-select-option>
                }
              </ion-select>
              <ion-select
                [label]="m.profileForm.year"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                [value]="year()"
                (ionChange)="year.set($event.detail.value)"
              >
                @for (option of years; track option) {
                  <ion-select-option [value]="option">{{ option }}</ion-select-option>
                }
              </ion-select>
            </div>
          }
          <ion-radio value="born-here" labelPlacement="end" justify="start">
            {{ m.profileForm.bornHere }}
          </ion-radio>
          <ion-radio value="not-said" labelPlacement="end" justify="start">
            {{ m.profileForm.tenureNotSaid }}
          </ion-radio>
        </ion-radio-group>
        <p class="field-error" role="alert">{{ errors().inCitySince }}</p>
      }

      <p class="field-error" role="alert">{{ errors().form }}</p>
      <ion-button class="save" type="submit" expand="block" [disabled]="busy()">
        @if (busy()) {
          <ion-spinner slot="start" name="crescent" aria-hidden="true" />
          {{ m.profileForm.saving }}
        } @else {
          {{ submitLabel() }}
        }
      </ion-button>
    </form>
  `,
  styles: `
    form {
      display: flex;
      flex-direction: column;
    }
    .area {
      margin: var(--wi-space-4) 0 0;
      padding: 0;
      border: 1px solid var(--wi-color-border-strong);
      border-radius: var(--wi-radius-sm);
    }
    .help {
      margin: var(--wi-space-1) 0 0;
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
    }
    .question {
      margin: var(--wi-space-6) 0 var(--wi-space-2);
      font-size: var(--wi-font-size-md);
      font-weight: var(--wi-font-weight-bold);
    }
    ion-radio {
      display: flex;
      min-height: var(--wi-touch-target);
    }
    .since {
      display: grid;
      grid-template-columns: 3fr 2fr;
      gap: var(--wi-space-3);
      margin: 0 0 var(--wi-space-2) var(--wi-space-8);
    }
    .field-error {
      margin: var(--wi-space-1) 0 0;
      color: var(--wi-color-danger);
      font-size: var(--wi-font-size-sm);
    }
    .field-error:empty {
      margin: 0;
    }
    .save {
      margin-top: var(--wi-space-6);
      min-height: var(--wi-touch-target);
    }
  `,
})
export class ProfileForm {
  protected readonly m = inject(MESSAGES);
  private readonly usersApi = inject(UsersApi);
  private readonly modals = inject(ModalController);

  readonly user = input.required<MeDto>();
  /** The home area to offer when the person has none yet (their browsing area). */
  readonly defaultArea = input<AreaDto | null>(null);
  readonly submitLabel = input.required<string>();
  readonly saved = output<MeDto>();

  protected readonly name = linkedSignal(() => this.user().displayName ?? '');
  protected readonly homeArea = linkedSignal<AreaDto | null>(
    () => this.user().homeArea ?? this.defaultArea(),
  );
  protected readonly tenure = linkedSignal<Tenure>(() => {
    const user = this.user();
    return user.bornHere ? 'born-here' : user.inCitySince ? 'moved' : 'not-said';
  });
  protected readonly month = linkedSignal<number | null>(() => {
    const since = this.user().inCitySince;
    return since ? Number(since.slice(5, 7)) : null;
  });
  protected readonly year = linkedSignal<number | null>(() => {
    const since = this.user().inCitySince;
    return since ? Number(since.slice(0, 4)) : null;
  });

  protected readonly errors = signal<FieldErrors>({});
  protected readonly busy = signal(false);

  /** This year back to 80 years ago. */
  protected readonly years = Array.from({ length: 81 }, (_, i) => new Date().getFullYear() - i);

  protected readonly homeAreaName = computed(() => {
    const area = this.homeArea();
    return area ? this.m.area.name(area.locality.name, area.city.name) : this.m.profileForm.homeAreaNone;
  });
  protected readonly homeAreaLabel = computed(() =>
    this.homeArea()
      ? this.m.profileForm.changeHomeArea(this.homeAreaName())
      : this.m.profileForm.chooseHomeArea,
  );

  protected tenureChanged(event: CustomEvent<{ value: Tenure }>): void {
    // Ionic's change events bubble: ignore the month and year selects inside the group.
    if (event.target !== event.currentTarget) return;
    this.tenure.set(event.detail.value);
  }

  protected async chooseHomeArea(): Promise<void> {
    const { AreaPickerPage } = await import('../area/area-picker-page');
    const modal = await this.modals.create({
      component: AreaPickerPage,
      componentProps: { mode: 'pick', selected: this.homeArea() },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<AreaDto>();
    if (role === 'picked' && data) {
      this.homeArea.set(data);
      this.errors.update(({ homeLocalityId: _, ...rest }) => rest);
    }
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    const request = this.request();
    if (!request) return;
    this.busy.set(true);
    this.errors.set({});
    try {
      this.saved.emit(await firstValueFrom(this.usersApi.updateProfile(request)));
    } catch (error) {
      this.errors.set(this.serverErrors(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** The request, or null with the problems shown. The API checks the same rules. */
  private request() {
    const errors: FieldErrors = {};
    const displayName = this.name().trim().replace(/\s+/g, ' ');
    if (displayName.length < 2) errors.displayName = this.m.profileForm.errors.name;

    const area = this.homeArea();
    const tenure = area ? this.tenure() : 'not-said';
    let inCitySince: string | null = null;
    if (tenure === 'moved') {
      const month = this.month();
      const year = this.year();
      if (!month || !year) {
        errors.inCitySince = this.m.profileForm.errors.month;
      } else {
        inCitySince = `${year}-${String(month).padStart(2, '0')}`;
        if (inCitySince > new Date().toISOString().slice(0, 7)) {
          errors.inCitySince = this.m.profileForm.errors.future;
        }
      }
    }
    this.errors.set(errors);
    if (Object.keys(errors).length > 0) return null;
    return {
      displayName,
      homeLocalityId: area?.locality.id ?? null,
      inCitySince,
      bornHere: tenure === 'born-here',
    };
  }

  private serverErrors(error: unknown): FieldErrors {
    if (error instanceof ApiError && error.kind === 'invalid' && error.issues.length > 0) {
      const errors: FieldErrors = {};
      for (const issue of error.issues) {
        if (issue.path === 'homeLocalityId') errors.homeLocalityId = this.m.profileForm.errors.homeArea;
        else if (issue.path === 'displayName') errors.displayName = this.m.profileForm.errors.name;
        else if (issue.path === 'inCitySince') errors.inCitySince = this.m.profileForm.errors.month;
        else errors.form = this.m.errors.serverShort;
      }
      return errors;
    }
    return { form: commonErrorMessage(error, this.m) };
  }
}
