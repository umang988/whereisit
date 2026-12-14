import { signal } from '@angular/core';
import type { MediaDto, MediaPurpose } from '@whereisit/shared-models';
import type { Messages } from '../i18n/messages';
import { photoErrorMessage, type PhotoUploader } from './photo-uploader';

/**
 * A photo on a form, from picking to uploaded. One picked before signing in is
 * held on the device and uploads when the form is sent.
 */
export type PhotoDraftState =
  | { status: 'preparing'; prepared: Promise<Blob> }
  | { status: 'held' | 'failed'; blob: Blob; preview: string }
  | { status: 'uploading'; blob: Blob; preview: string; done: Promise<MediaDto | null> }
  | { status: 'ready'; media: MediaDto; preview: string };

/**
 * The photo of one form: the same behaviour as the photo on Ask, for any
 * purpose. The form shows `state` and `error`, and asks `mediaIdForSend()`
 * when it is sent.
 */
export class PhotoDraft {
  readonly state = signal<PhotoDraftState | null>(null);
  readonly error = signal<string | null>(null);

  constructor(
    private readonly uploader: PhotoUploader,
    private readonly purpose: MediaPurpose,
    private readonly m: Messages,
    /** Uploads start at once when signed in; otherwise they wait for the send. */
    private readonly signedIn: () => boolean,
  ) {}

  async pick(file: Blob): Promise<void> {
    const prepared = this.uploader.prepare(file);
    const preparing: PhotoDraftState = { status: 'preparing', prepared };
    this.replace(preparing);
    this.error.set(null);
    const blob = await prepared;
    if (this.state() !== preparing) return; // removed or replaced meanwhile
    const preview = URL.createObjectURL(blob);
    if (this.signedIn()) void this.upload(blob, preview);
    else this.state.set({ status: 'held', blob, preview });
  }

  retry(): void {
    const state = this.state();
    if (state?.status === 'failed') void this.upload(state.blob, state.preview);
  }

  remove(): void {
    this.replace(null);
    this.error.set(null);
  }

  /** The uploaded image's id, null without a photo, or false when it couldn't be uploaded. */
  async mediaIdForSend(): Promise<string | null | false> {
    const state = this.state();
    if (!state) return null;
    if (state.status === 'ready') return state.media.id;
    if (state.status === 'preparing') {
      await state.prepared; // pick() moves it on first
      return this.mediaIdForSend();
    }
    const media =
      state.status === 'uploading' ? await state.done : await this.upload(state.blob, state.preview);
    return media ? media.id : false;
  }

  /** Lets go of the preview's memory. Call when the form goes away. */
  destroy(): void {
    this.forget(this.state());
  }

  private upload(blob: Blob, preview: string): Promise<MediaDto | null> {
    const done = this.uploader.upload(blob, this.purpose).then(
      (media) => {
        if (this.state() !== uploading) return null;
        this.state.set({ status: 'ready', media, preview });
        return media;
      },
      (error: unknown) => {
        if (this.state() !== uploading) return null;
        this.state.set({ status: 'failed', blob, preview });
        this.error.set(photoErrorMessage(error, this.m));
        return null;
      },
    );
    const uploading: PhotoDraftState = { status: 'uploading', blob, preview, done };
    this.state.set(uploading);
    this.error.set(null);
    return done;
  }

  private replace(next: PhotoDraftState | null): void {
    const previous = this.state();
    this.state.set(next);
    const kept = next && 'preview' in next ? next.preview : null;
    if (previous && 'preview' in previous && previous.preview !== kept) this.forget(previous);
  }

  private forget(state: PhotoDraftState | null): void {
    if (state && 'preview' in state && state.preview.startsWith('blob:')) {
      URL.revokeObjectURL(state.preview);
    }
  }
}
