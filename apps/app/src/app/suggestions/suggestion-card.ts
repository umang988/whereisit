import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import type { SuggestionDto } from '@whereisit/shared-models';
import { MESSAGES } from '../i18n/messages';
import { directionsUrl, externalLinkTarget } from '../places/directions';
import { TrustLine } from './trust-line';

/**
 * One suggestion on a request, docs/design/UX.md §3: the connection label
 * first when there is one (AffiliationLabel), the place, what they said, the
 * trust line, the place's confirmations, then Helpful, Call and Directions.
 */
@Component({
  selector: 'wi-suggestion-card',
  imports: [IonButton, IonIcon, RouterLink, TrustLine],
  template: `
    @let s = suggestion();
    @if (s.affiliation !== 'none') {
      <p class="affiliation">
        <ion-icon name="link-outline" aria-hidden="true" />
        {{ m.suggestion.affiliation[s.affiliation] }}
      </p>
    }
    @if (s.place; as place) {
      <a class="place" [routerLink]="['/places', place.id]">
        <span class="place-name">{{ place.name }}</span>
        <span class="wi-visually-hidden">, </span>
        <span class="place-meta">{{ m.suggestion.placeMeta(place.localityName, place.distanceMeters) }}</span>
      </a>
    }
    <p class="body">{{ s.body }}</p>
    <wi-trust-line [suggestion]="s" [area]="area()" />
    @if (s.place && s.place.confirmationsCount > 0) {
      <p class="confirmations">
        <ion-icon name="checkmark-circle-outline" aria-hidden="true" />
        {{ m.place.confirmations(s.place.confirmationsCount) }}
      </p>
    }
    <div class="actions">
      @if (mine()) {
        <p class="yours">{{ m.suggestion.yours }} · {{ m.suggestion.helpfulCount(s.helpfulCount) }}</p>
      } @else {
        <ion-button
          class="helpful"
          size="small"
          [fill]="s.helpfulByViewer ? 'solid' : 'outline'"
          [attr.aria-pressed]="s.helpfulByViewer"
          (click)="helpful.emit(s)"
        >
          <ion-icon slot="start" [name]="s.helpfulByViewer ? 'thumbs-up' : 'thumbs-up-outline'" aria-hidden="true" />
          {{ m.suggestion.helpful }} ({{ s.helpfulCount }})
        </ion-button>
      }
      @if (s.place; as place) {
        @if (place.phone; as phone) {
          <ion-button size="small" fill="clear" [href]="'tel:' + phone" [attr.aria-label]="m.place.callLabel(place.name)">
            <ion-icon slot="start" name="call-outline" aria-hidden="true" />
            {{ m.place.call }}
          </ion-button>
        }
        <ion-button
          size="small"
          fill="clear"
          [href]="directions()"
          [target]="linkTarget ?? undefined"
          rel="noopener"
          [attr.aria-label]="m.place.directionsLabel(place.name)"
        >
          <ion-icon slot="start" name="navigate-outline" aria-hidden="true" />
          {{ m.place.directions }}
        </ion-button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      padding: var(--wi-space-4);
      border: 1px solid var(--wi-color-border);
      border-radius: var(--wi-radius-md);
      background: var(--wi-color-surface-community);
    }
    .affiliation {
      display: inline-flex;
      align-items: center;
      gap: var(--wi-space-1);
      margin: 0 0 var(--wi-space-2);
      padding: 2px var(--wi-space-2);
      border: 1px solid var(--wi-color-border-strong);
      border-radius: var(--wi-radius-pill);
      font-size: var(--wi-font-size-sm);
      font-weight: var(--wi-font-weight-medium);
    }
    .place {
      display: flex;
      flex-direction: column;
      min-height: var(--wi-touch-target);
      justify-content: center;
      color: inherit;
      text-decoration: none;
    }
    .place-name {
      color: var(--wi-color-primary);
      font-size: var(--wi-font-size-lg);
      font-weight: var(--wi-font-weight-bold);
      line-height: var(--wi-line-height-tight);
      text-decoration: underline;
      text-underline-offset: 3px;
      overflow-wrap: anywhere;
    }
    .place-meta,
    .yours {
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
    }
    .body {
      margin: var(--wi-space-2) 0 var(--wi-space-3);
      line-height: var(--wi-line-height-body);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .confirmations {
      display: flex;
      align-items: center;
      gap: var(--wi-space-1);
      margin: var(--wi-space-2) 0 0;
      font-size: var(--wi-font-size-sm);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--wi-space-1);
      margin-top: var(--wi-space-3);
    }
    .actions ion-button {
      margin: 0;
      min-height: var(--wi-touch-target);
    }
    .yours {
      margin: 0 var(--wi-space-2) 0 0;
    }
  `,
})
export class SuggestionCard {
  protected readonly m = inject(MESSAGES);

  readonly suggestion = input.required<SuggestionDto>();
  /** The request's area, for the trust line. */
  readonly area = input.required<string>();
  /** The viewer wrote it: no Helpful button, the count instead. */
  readonly mine = input(false);
  readonly helpful = output<SuggestionDto>();

  protected readonly directions = computed(() => {
    const place = this.suggestion().place;
    return place ? directionsUrl(place.location, place.name) : '';
  });
  protected readonly linkTarget = externalLinkTarget();
}
