import { Component, computed, inject, input } from '@angular/core';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSkeletonText } from '@ionic/angular/ion-skeleton-text';
import { MESSAGES } from '../i18n/messages';

const WIDTHS = [72, 55, 80, 60, 68, 50, 76, 58];

/** Placeholder rows while a list loads, so the screen keeps its shape on a slow connection. */
@Component({
  selector: 'wi-list-skeleton',
  imports: [IonItem, IonLabel, IonList, IonSkeletonText],
  template: `
    <ion-list aria-hidden="true">
      @for (width of widths(); track $index) {
        <ion-item lines="full">
          <ion-label>
            <ion-skeleton-text [animated]="animated" [style.width.%]="width" />
          </ion-label>
        </ion-item>
      }
    </ion-list>
    <span class="wi-visually-hidden" role="status">{{ m.common.loading }}</span>
  `,
  host: { 'aria-busy': 'true' },
})
export class ListSkeleton {
  protected readonly m = inject(MESSAGES);
  readonly rows = input(6);
  protected readonly widths = computed(() =>
    Array.from({ length: this.rows() }, (_, i) => WIDTHS[i % WIDTHS.length]),
  );
  protected readonly animated = !prefersReducedMotion();
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
