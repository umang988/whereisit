import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { CatalogApi } from '@whereisit/api-client';
import { MESSAGES } from '../i18n/messages';
import { ErrorState } from '../ui/error-state';
import { ListSkeleton } from '../ui/list-skeleton';
import type { FeedCategory } from './feed-categories';

/**
 * Choose the categories someone knows, so the feed shows requests they can
 * help with (FEED-01). Closes with the choice, role `done`; none means all.
 */
@Component({
  selector: 'wi-category-filter-modal',
  imports: [
    ErrorState,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonItem,
    IonList,
    IonTitle,
    IonToolbar,
    ListSkeleton,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="cancel()">{{ m.common.cancel }}</ion-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">{{ m.categoryFilter.title }}</ion-title>
        <ion-buttons slot="end">
          <ion-button [strong]="true" (click)="done()">{{ m.categoryFilter.done }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <p class="intro">{{ m.categoryFilter.intro }}</p>
      @if (categories.hasValue()) {
        <ion-list lines="full">
          <ion-item>
            <ion-checkbox
              justify="start"
              labelPlacement="end"
              [checked]="chosen().size === 0"
              (ionChange)="all($event)"
            >
              {{ m.categoryFilter.all }}
            </ion-checkbox>
          </ion-item>
          @for (category of categories.value(); track category.id) {
            <ion-item>
              <ion-checkbox
                justify="start"
                labelPlacement="end"
                [checked]="chosen().has(category.id)"
                (ionChange)="toggle(category.id, $event.detail.checked)"
              >
                {{ category.name }}
              </ion-checkbox>
            </ion-item>
          }
        </ion-list>
      } @else if (categories.error()) {
        <wi-error-state [error]="categories.error()" (retry)="categories.reload()" />
      } @else {
        <wi-list-skeleton />
      }
    </ion-content>
  `,
  styles: `
    .intro {
      margin: var(--wi-space-4);
      color: var(--wi-color-text-muted);
    }

    ion-item {
      --min-height: var(--wi-touch-target);
    }
  `,
})
export class CategoryFilterModal implements OnInit {
  protected readonly m = inject(MESSAGES);
  private readonly modals = inject(ModalController);
  private readonly catalogApi = inject(CatalogApi);

  /** The current choice. */
  readonly selected = input<readonly FeedCategory[]>([]);

  protected readonly categories = rxResource({ stream: () => this.catalogApi.categories() });
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());

  private readonly names = computed(
    () => new Map((this.categories.hasValue() ? this.categories.value() : []).map((c) => [c.id, c.name])),
  );

  ngOnInit(): void {
    this.chosen.set(new Set(this.selected().map((c) => c.id)));
  }

  protected all(event: Event): void {
    this.chosen.set(new Set());
    // Unticking "All" on its own means nothing: it stays ticked until a category is.
    (event.target as HTMLIonCheckboxElement).checked = true;
  }

  protected toggle(id: string, checked: boolean): void {
    this.chosen.update((chosen) => {
      const next = new Set(chosen);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected cancel(): void {
    void this.modals.dismiss(null, 'cancel');
  }

  protected done(): void {
    const names = this.names();
    const choice: FeedCategory[] = [...this.chosen()].flatMap((id) => {
      const name = names.get(id) ?? this.selected().find((c) => c.id === id)?.name;
      return name ? [{ id, name }] : [];
    });
    void this.modals.dismiss(choice, 'done');
  }
}
