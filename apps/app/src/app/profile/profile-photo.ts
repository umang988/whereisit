import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { UsersApi } from '@whereisit/api-client';
import { firstValueFrom } from 'rxjs';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { photoErrorMessage, PhotoUploader } from '../media/photo-uploader';
import { Avatar } from '../ui/avatar';
import { commonErrorMessage } from '../ui/error-message';

/**
 * The profile photo (AUTH-03): add, change or remove. Saved as soon as it is
 * chosen; the API crops it square and strips its metadata.
 */
@Component({
  selector: 'wi-profile-photo',
  imports: [Avatar, IonButton, IonIcon, IonSpinner],
  template: `
    @if (session.user(); as user) {
      <wi-avatar [name]="user.displayName" [photoUrl]="user.photoUrl" [size]="88" />
      <div class="side">
        <h2 class="label">{{ m.profilePhoto.label }}</h2>
        <p class="help">{{ m.profilePhoto.help }}</p>
        <div class="actions">
          <ion-button fill="outline" size="small" [disabled]="busy()" (click)="pick()">
            @if (busy() === 'upload') {
              <ion-spinner slot="start" name="crescent" aria-hidden="true" />
              {{ m.profilePhoto.uploading }}
            } @else {
              <ion-icon slot="start" name="camera-outline" aria-hidden="true" />
              {{ user.photoUrl ? m.profilePhoto.change : m.profilePhoto.add }}
            }
          </ion-button>
          @if (user.photoUrl) {
            <ion-button
              fill="clear"
              size="small"
              color="danger"
              [disabled]="busy()"
              (click)="remove()"
            >
              {{ m.profilePhoto.remove }}
            </ion-button>
          }
        </div>
        <p class="status" role="status">{{ status() }}</p>
        <p class="error" role="alert">{{ error() }}</p>
      </div>
      <input
        #fileInput
        class="wi-visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        tabindex="-1"
        aria-hidden="true"
        (change)="picked($event)"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: var(--wi-space-4);
      margin-bottom: var(--wi-space-6);
    }
    .side {
      min-width: 0;
    }
    .label {
      margin: 0;
      font-size: var(--wi-font-size-md);
      font-weight: var(--wi-font-weight-bold);
    }
    .help {
      margin: var(--wi-space-1) 0 0;
      color: var(--wi-color-text-muted);
      font-size: var(--wi-font-size-sm);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--wi-space-2);
      margin-top: var(--wi-space-2);
    }
    .actions ion-button {
      margin: 0;
      min-height: var(--wi-touch-target);
    }
    .status,
    .error {
      margin: var(--wi-space-2) 0 0;
      font-size: var(--wi-font-size-sm);
    }
    .error {
      color: var(--wi-color-danger);
    }
    .status:empty,
    .error:empty {
      margin: 0;
    }
  `,
})
export class ProfilePhoto {
  protected readonly m = inject(MESSAGES);
  protected readonly session = inject(Session);
  private readonly usersApi = inject(UsersApi);
  private readonly photos = inject(PhotoUploader);

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly busy = signal<'upload' | 'remove' | null>(null);
  protected readonly status = signal('');
  protected readonly error = signal('');

  protected pick(): void {
    this.fileInput()?.nativeElement.click();
  }

  protected async picked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // so picking the same file again still fires
    if (!file || this.busy()) return;
    this.start('upload');
    try {
      const prepared = await this.photos.prepare(file);
      const media = await this.photos.upload(prepared, 'avatar');
      this.session.updateUser(await firstValueFrom(this.usersApi.setPhoto({ mediaId: media.id })));
      this.status.set(this.m.profilePhoto.saved);
    } catch (error) {
      this.error.set(photoErrorMessage(error, this.m));
    } finally {
      this.busy.set(null);
    }
  }

  protected async remove(): Promise<void> {
    if (this.busy()) return;
    this.start('remove');
    try {
      this.session.updateUser(await firstValueFrom(this.usersApi.removePhoto()));
      this.status.set(this.m.profilePhoto.removed);
    } catch (error) {
      this.error.set(commonErrorMessage(error, this.m));
    } finally {
      this.busy.set(null);
    }
  }

  private start(work: 'upload' | 'remove'): void {
    this.busy.set(work);
    this.status.set('');
    this.error.set('');
  }
}
