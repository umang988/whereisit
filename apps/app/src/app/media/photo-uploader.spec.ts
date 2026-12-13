import { TestBed } from '@angular/core/testing';
import { MediaApi } from '@whereisit/api-client';
import type { MediaDto, MediaUploadDto } from '@whereisit/shared-models';
import { of, throwError } from 'rxjs';
import { MESSAGES } from '../i18n/messages';
import { apiError } from '../testing/fixtures';
import {
  ImagePreparer,
  photoErrorMessage,
  PhotoNotUploadableError,
  PhotoUploader,
} from './photo-uploader';

const ticket: MediaUploadDto = {
  mediaId: '0193a000-0000-7000-8000-0000000000e1',
  url: 'http://localhost:3000/api/media/local/uploads/0193a000-0000-7000-8000-0000000000e1?sig=x',
  headers: { 'content-type': 'image/jpeg' },
  expiresAt: '2026-12-13T12:10:00.000Z',
};
const media: MediaDto = { id: ticket.mediaId, url: 'http://localhost/m/x.webp', width: 800, height: 600 };

function setUp() {
  const mediaApi = {
    createUpload: vi.fn(() => of(ticket)),
    upload: vi.fn(() => of('')),
    complete: vi.fn(() => of(media)),
  };
  TestBed.configureTestingModule({ providers: [{ provide: MediaApi, useValue: mediaApi }] });
  return { uploader: TestBed.inject(PhotoUploader), mediaApi };
}

describe('PhotoUploader', () => {
  it('asks where to put the photo, sends it there, then has it processed', async () => {
    const { uploader, mediaApi } = setUp();
    const photo = new Blob([new Uint8Array(2048)], { type: 'image/jpeg' });
    await expect(uploader.upload(photo, 'request_photo')).resolves.toEqual(media);
    expect(mediaApi.createUpload).toHaveBeenCalledWith({
      purpose: 'request_photo',
      contentType: 'image/jpeg',
      byteSize: 2048,
    });
    expect(mediaApi.upload).toHaveBeenCalledWith(ticket, photo);
    expect(mediaApi.complete).toHaveBeenCalledWith(ticket.mediaId);
  });

  it('refuses types and sizes the API would refuse, before sending anything', async () => {
    const { uploader, mediaApi } = setUp();
    await expect(
      uploader.upload(new Blob(['GIF89a'], { type: 'image/gif' }), 'avatar'),
    ).rejects.toEqual(new PhotoNotUploadableError('type'));
    const huge = new Blob([new Uint8Array(10 * 1024 * 1024 + 1)], { type: 'image/png' });
    await expect(uploader.upload(huge, 'avatar')).rejects.toMatchObject({ reason: 'size' });
    expect(mediaApi.createUpload).not.toHaveBeenCalled();
  });

  it('passes on a failed step', async () => {
    const { uploader, mediaApi } = setUp();
    mediaApi.complete.mockReturnValue(throwError(() => apiError('invalid', 400, { code: 'not_an_image' })));
    await expect(
      uploader.upload(new Blob(['x'], { type: 'image/png' }), 'avatar'),
    ).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('keeps the original where the device cannot redraw it', async () => {
    const original = new Blob(['not really an image'], { type: 'image/jpeg' });
    await expect(TestBed.inject(ImagePreparer).prepare(original)).resolves.toBe(original);
  });
});

describe('photoErrorMessage', () => {
  it('says what to do about each failure', () => {
    const m = TestBed.inject(MESSAGES);
    expect(photoErrorMessage(new PhotoNotUploadableError('type'), m)).toBe(m.photo.errors.type);
    expect(photoErrorMessage(new PhotoNotUploadableError('size'), m)).toBe(m.photo.errors.tooLarge);
    expect(photoErrorMessage(apiError('invalid', 400, { code: 'not_an_image' }), m)).toBe(
      m.photo.errors.unreadable,
    );
    expect(photoErrorMessage(apiError('network', 0), m)).toBe(m.errors.networkShort);
    expect(photoErrorMessage(apiError('server', 500), m)).toBe(m.photo.errors.failed);
  });
});
