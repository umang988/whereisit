import { Component, computed, inject, input } from '@angular/core';
import type { SuggestionDto } from '@whereisit/shared-models';
import { MESSAGES } from '../i18n/messages';
import { Avatar } from '../ui/avatar';

/**
 * Why to trust a suggestion (REP-02, docs/design/UX.md §5 TrustLine): who
 * made it, roughly how far away they live, how long they've lived in the
 * city, how they know, and how many of their suggestions worked out. Never
 * the exact location: the API sends a band, not a distance.
 */
@Component({
  selector: 'wi-trust-line',
  imports: [Avatar],
  template: `
    <wi-avatar [name]="suggestion().author.displayName" [photoUrl]="suggestion().author.photoUrl" [size]="32" />
    <div>
      <p class="line">{{ line() }}</p>
      @if (suggestion().trust.confirmedSuggestions > 0) {
        <p class="confirmed">{{ m.suggestion.confirmedSuggestions(suggestion().trust.confirmedSuggestions) }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: var(--wi-space-2);
    }
    p {
      margin: 0;
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
      line-height: var(--wi-line-height-body);
    }
    .line {
      color: var(--wi-color-text);
    }
  `,
})
export class TrustLine {
  protected readonly m = inject(MESSAGES);

  readonly suggestion = input.required<SuggestionDto>();
  /** The request's area, for "lives in Baner". */
  readonly area = input.required<string>();

  protected readonly line = computed(() => {
    const s = this.suggestion();
    return this.m.suggestion.trustLine(
      s.author.displayName,
      s.trust.distance,
      this.area(),
      s.author,
      s.knowledgeSource,
      s.place !== null,
    );
  });
}
