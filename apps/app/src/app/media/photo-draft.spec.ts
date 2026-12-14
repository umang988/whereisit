import { TestBed } from '@angular/core/testing';
import type { MediaDto } from '@whereisit/shared-models';
import { MESSAGES } from '../i18n/messages';
import { apiError, requestPhoto } from '../testing/fixtures';
import { PhotoDraft } from './photo-draft';
import type { PhotoUploader } from './photo-uploader';

function draft(signedIn = true) {
  const uploader = {
    prepare: vi.fn(async (blob: Blob) => blob),
    upload: vi.fn<(blob: Blob, purpose: string) => Promise<MediaDto>>(async () => requestPhoto),
  };
  const photo = new PhotoDraft(
    uploader as unknown as PhotoUploader,
    'place_photo',
    TestBed.inject(MESSAGES),
    () => signedIn,
  );
  return { photo, uploader };
}

const file = () => new Blob([new Uint8Array(64)], { type: 'image/jpeg' });

describe('PhotoDraft', () => {
  beforeEach(() => {
    let previews = 0;
    Object.assign(URL, {
      createObjectURL: vi.fn(() => `blob:preview-${++previews}`),
      revokeObjectURL: vi.fn(),
    });
  });

  it('uploads at once when signed in, for its purpose', async () => {
    const { photo, uploader } = draft();
    const picked = file();
    await photo.pick(picked);
    expect(uploader.upload).toHaveBeenCalledWith(picked, 'place_photo');
    expect(await photo.mediaIdForSend()).toBe(requestPhoto.id);
    expect(photo.state()).toMatchObject({ status: 'ready', preview: 'blob:preview-1' });
  });

  it('holds the photo until the form is sent when signed out', async () => {
    const { photo, uploader } = draft(false);
    await photo.pick(file());
    expect(photo.state()?.status).toBe('held');
    expect(uploader.upload).not.toHaveBeenCalled();
    expect(await photo.mediaIdForSend()).toBe(requestPhoto.id);
  });

  it('says why an upload failed, retries, and tries again at send', async () => {
    const { photo, uploader } = draft();
    const m = TestBed.inject(MESSAGES);
    uploader.upload.mockRejectedValueOnce(apiError('network', 0));
    await photo.pick(file());
    await vi.waitFor(() => expect(photo.state()?.status).toBe('failed'));
    expect(photo.error()).toBe(m.errors.networkShort);

    uploader.upload.mockRejectedValueOnce(apiError('server', 500));
    photo.retry();
    await vi.waitFor(() => expect(photo.error()).toBe(m.photo.errors.failed));
    expect(await photo.mediaIdForSend()).toBe(requestPhoto.id);
    expect(photo.error()).toBeNull();
  });

  it('answers false when the photo still cannot be uploaded at send', async () => {
    const { photo, uploader } = draft(false);
    uploader.upload.mockRejectedValue(apiError('network', 0));
    await photo.pick(file());
    expect(await photo.mediaIdForSend()).toBe(false);
  });

  it('sends nothing once removed, and lets go of replaced previews', async () => {
    const { photo } = draft();
    expect(await photo.mediaIdForSend()).toBeNull();
    await photo.pick(file());
    await photo.pick(file());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-1');
    photo.remove();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-2');
    expect(await photo.mediaIdForSend()).toBeNull();
  });
});
