import { Component, computed, inject, input } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonNote } from '@ionic/angular/ion-note';
import { IonSearchbar } from '@ionic/angular/ion-searchbar';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { NavController } from '@ionic/angular/nav-controller';
import type { LocalityDto } from '@whereisit/shared-models';
import { MESSAGES } from '../i18n/messages';
import { EmptyState } from '../ui/empty-state';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';
import { safeNextUrl } from './area-guard';
import { AreaPickerModel, type LocateOutcome } from './area-picker-model';
import { AreaStore, type SelectedArea } from './area-store';

/**
 * Pick a city, then a locality, by device location or from the list (AUTH-01).
 * First run (`/welcome`) and changing area later (`/area`) share this page.
 */
@Component({
  selector: 'wi-area-picker-page',
  imports: [
    EmptyState,
    ErrorState,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonNote,
    IonSearchbar,
    IonSpinner,
    IonTitle,
    IonToolbar,
    ListSkeleton,
  ],
  providers: [AreaPickerModel],
  templateUrl: './area-picker-page.html',
  styleUrl: './area-picker-page.scss',
})
export class AreaPickerPage {
  protected readonly m = inject(MESSAGES);
  protected readonly model = inject(AreaPickerModel);
  private readonly store = inject(AreaStore);
  private readonly nav = inject(NavController);

  /** From the route's data. */
  readonly mode = input<'first-run' | 'change'>('first-run');
  /** Query parameter: where to continue afterwards. */
  readonly next = input<string>();

  protected readonly nextUrl = computed(() => safeNextUrl(this.next()));
  protected readonly title = computed(() =>
    this.mode() === 'change' ? this.m.area.picker.titleChange : this.m.area.picker.titleFirstRun,
  );

  protected readonly locateMessage = computed(() => {
    const outcome = this.model.locateOutcome();
    return outcome ? this.m.area.picker.locate[messageKey[outcome]] : '';
  });

  protected async choose(locality: LocalityDto): Promise<void> {
    const area = this.model.areaFor(locality);
    if (area) await this.finish(area);
  }

  protected async useMyLocation(): Promise<void> {
    const area = await this.model.locate();
    if (area) await this.finish(area);
  }

  protected search(value: string | null | undefined): void {
    this.model.query.set(value ?? '');
  }

  private async finish(area: SelectedArea): Promise<void> {
    await this.store.select(area);
    if (this.mode() === 'change') {
      await this.nav.navigateBack(this.nextUrl());
    } else {
      await this.nav.navigateRoot(this.nextUrl());
    }
  }
}

const messageKey = {
  denied: 'denied',
  off: 'off',
  unavailable: 'unavailable',
  'not-covered': 'notCovered',
  network: 'network',
} as const satisfies Record<LocateOutcome, string>;
