import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular/provide';
import { UsersApi } from '@whereisit/api-client';
import type { MeDto } from '@whereisit/shared-models';
import { of, throwError } from 'rxjs';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { PhotoNotUploadableError, PhotoUploader } from '../media/photo-uploader';
import { apiError, asha } from '../testing/fixtures';
import { ProfilePhoto } from './profile-photo';

const avatarUrl = 'http://localhost:3000/api/media/local/m/0193a000-0000-7000-8000-0000000000e2.webp';
const avatar = { id: '0193a000-0000-7000-8000-0000000000e2', url: avatarUrl, width: 512, height: 512 };

async function render(user: MeDto) {
  registerIcons();
  const me = signal<MeDto | null>(user);
  const session = { user: me, updateUser: vi.fn((next: MeDto) => me.set(next)) };
  const usersApi = {
    setPhoto: vi.fn(() => of({ ...asha, photoUrl: avatarUrl })),
    removePhoto: vi.fn(() => of({ ...asha, photoUrl: null })),
  };
  const photos = {
    prepare: vi.fn(async (blob: Blob) => blob),
    upload: vi.fn(async () => avatar),
  };
  TestBed.configureTestingModule({
    imports: [ProfilePhoto],
    providers: [
      provideIonicAngular(),
      { provide: Session, useValue: session },
      { provide: UsersApi, useValue: usersApi },
      { provide: PhotoUploader, useValue: photos },
    ],
  });
  const fixture = TestBed.createComponent(ProfilePhoto);
  await stable(fixture);
  return {
    fixture,
    session,
    usersApi,
    photos,
    element: fixture.nativeElement as HTMLElement,
    m: TestBed.inject(MESSAGES),
  };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  await fixture.whenStable();
}

function pickFile(element: HTMLElement, file: File) {
  const input = element.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('No file input');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

function button(element: HTMLElement, text: string): HTMLElement | undefined {
  return Array.from(element.querySelectorAll<HTMLElement>('ion-button')).find((b) =>
    b.textContent?.includes(text),
  );
}

describe('ProfilePhoto', () => {
  it('adds a photo: uploads it as an avatar and shows it at once', async () => {
    const { fixture, element, m, usersApi, photos, session } = await render(asha);
    expect(button(element, m.profilePhoto.add)).toBeDefined();
    expect(button(element, m.profilePhoto.remove)).toBeUndefined();

    const file = new File([new Uint8Array(256)], 'me.png', { type: 'image/png' });
    pickFile(element, file);
    await stable(fixture);
    expect(photos.upload).toHaveBeenCalledWith(file, 'avatar');
    expect(usersApi.setPhoto).toHaveBeenCalledWith({ mediaId: avatar.id });
    expect(session.updateUser).toHaveBeenCalledWith(expect.objectContaining({ photoUrl: avatarUrl }));
    expect(element.querySelector('wi-avatar img')?.getAttribute('src')).toBe(avatarUrl);
    expect(element.querySelector('[role="status"]')?.textContent).toContain(m.profilePhoto.saved);
    expect(button(element, m.profilePhoto.change)).toBeDefined();
  });

  it('removes the photo', async () => {
    const { fixture, element, m, usersApi } = await render({ ...asha, photoUrl: avatarUrl });
    button(element, m.profilePhoto.remove)?.click();
    await stable(fixture);
    expect(usersApi.removePhoto).toHaveBeenCalled();
    expect(element.querySelector('wi-avatar img')).toBeNull();
    expect(element.querySelector('[role="status"]')?.textContent).toContain(m.profilePhoto.removed);
  });

  it('says why a photo could not be used, and keeps the old one', async () => {
    const { fixture, element, m, photos, usersApi } = await render({ ...asha, photoUrl: avatarUrl });
    photos.upload.mockRejectedValueOnce(new PhotoNotUploadableError('size'));
    pickFile(element, new File(['x'], 'huge.jpg', { type: 'image/jpeg' }));
    await stable(fixture);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(m.photo.errors.tooLarge);
    expect(usersApi.setPhoto).not.toHaveBeenCalled();
    expect(element.querySelector('wi-avatar img')?.getAttribute('src')).toBe(avatarUrl);

    usersApi.removePhoto.mockReturnValueOnce(throwError(() => apiError('network', 0)));
    button(element, m.profilePhoto.remove)?.click();
    await stable(fixture);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(m.errors.networkShort);
  });
});
