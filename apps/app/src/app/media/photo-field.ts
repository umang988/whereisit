import { Component, ElementRef, inject, input, viewChild } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { MESSAGES } from '../i18n/messages';
import type { PhotoDraft } from './photo-draft';

/**
 * One optional photo on a form: "Add photo", then a preview with its upload
 * state, retry and remove. The form owns the `PhotoDraft`.
 */
@Component({
  selector: 'wi-photo-field',
  imports: [IonButton, IonIcon, IonSpinner],
  template: `
    <input
      #fileInput
      class="wi-visually-hidden"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      tabindex="-1"
      aria-hidden="true"
      (change)="picked($event)"
    />
    @if (draft().state(); as photo) {
      <div class="photo">
        @if (photo.status === 'preparing') {
          <div class="preview placeholder">
            <ion-spinner name="crescent" aria-hidden="true" />
          </div>
          <p class="status" role="status">{{ m.photo.preparing }}</p>
        } @else {
          <img class="preview" [src]="photo.preview" [alt]="alt()" />
          <div class="side">
            <p class="status" role="status">
              @if (photo.status === 'uploading') {
                <ion-spinner name="crescent" aria-hidden="true" />
                {{ m.photo.uploading }}
              } @else if (photo.status === 'held') {
                {{ m.photo.waiting }}
              }
            </p>
            @if (photo.status === 'failed') {
              <ion-button fill="outline" size="small" (click)="draft().retry()">
                {{ m.photo.retry }}
              </ion-button>
            }
            <ion-button fill="clear" size="small" color="danger" (click)="draft().remove()">
              <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
              {{ m.photo.remove }}
            </ion-button>
          </div>
        }
      </div>
    } @else {
      <ion-button class="add" fill="outline" (click)="pick()">
        <ion-icon slot="start" name="camera-outline" aria-hidden="true" />
        {{ addLabel() }}
      </ion-button>
    }
    <p class="error" role="alert">{{ draft().error() }}</p>
  `,
  styles: `
    :host {
      display: block;
    }
    .photo {
      display: flex;
      align-items: flex-start;
      gap: var(--wi-space-3);
    }
    .preview {
      flex: none;
      width: 96px;
      height: 96px;
      border-radius: var(--wi-radius-md);
      background: var(--wi-color-surface-community);
      object-fit: cover;
    }
    .placeholder {
      display: grid;
      place-items: center;
    }
    .side {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-width: 0;
    }
    .status {
      display: flex;
      align-items: center;
      gap: var(--wi-space-2);
      margin: var(--wi-space-2) 0 var(--wi-space-1);
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
    }
    .status:empty {
      margin: 0;
    }
    .status ion-spinner {
      width: 16px;
      height: 16px;
    }
    .add {
      margin: 0;
      min-height: var(--wi-touch-target);
    }
    .error {
      margin: var(--wi-space-2) 0 0;
      color: var(--wi-color-danger);
      font-size: var(--wi-font-size-sm);
    }
    .error:empty {
      margin: 0;
    }
  `,
})
export class PhotoField {
  protected readonly m = inject(MESSAGES);
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');

  readonly draft = input.required<PhotoDraft>();
  /** Describes the preview for screen readers. */
  readonly alt = input.required<string>();
  readonly addLabel = input.required<string>();

  protected pick(): void {
    this.fileInput().nativeElement.click();
  }

  protected picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so picking the same file again still fires
    if (file) void this.draft().pick(file);
  }
}
