import { Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';

/**
 * A person's photo, else the first letter of their name, else a silhouette.
 * Decorative: the name is always written next to it.
 */
@Component({
  selector: 'wi-avatar',
  imports: [IonIcon],
  template: `
    @if (photoUrl(); as url) {
      <img [src]="url" alt="" />
    } @else if (initial()) {
      {{ initial() }}
    } @else {
      <ion-icon name="person-circle-outline" />
    }
  `,
  host: { 'aria-hidden': 'true', '[style.--size.px]': 'size()' },
  styles: `
    :host {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--size);
      height: var(--size);
      overflow: hidden;
      border-radius: var(--wi-radius-pill);
      background: var(--ion-color-primary);
      color: var(--ion-color-primary-contrast);
      font-size: calc(var(--size) * 0.45);
      font-weight: var(--wi-font-weight-bold);
      line-height: 1;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    ion-icon {
      font-size: calc(var(--size) * 0.7);
    }
  `,
})
export class Avatar {
  readonly name = input<string | null>(null);
  readonly photoUrl = input<string | null>(null);
  readonly size = input(40);

  protected readonly initial = computed(() => {
    const name = this.name()?.trim();
    return name ? name[0].toLocaleUpperCase() : '';
  });
}
