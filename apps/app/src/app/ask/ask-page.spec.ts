import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, CatalogApi, RequestsApi } from '@whereisit/api-client';
import type { CreateRequestRequest, RequestDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY, AreaStore } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { PhotoUploader } from '../media/photo-uploader';
import {
  apiError,
  baner,
  banerArea,
  blazerRequest,
  MemoryStorage,
  plumbing,
  pune,
  requestPhoto,
  tailoring,
  vimanNagar,
} from '../testing/fixtures';
import { ASK_DRAFT_KEY, type AskDraft } from './ask-draft';
import { AskPage } from './ask-page';

const TITLE = 'Tailor who can alter a blazer by Friday';

async function render(options: { draft?: AskDraft; signedIn?: boolean } = {}) {
  registerIcons();
  const storage = new MemoryStorage({
    [AREA_STORAGE_KEY]: JSON.stringify(banerArea),
    ...(options.draft ? { [ASK_DRAFT_KEY]: JSON.stringify(options.draft) } : {}),
  });
  const catalogApi = { categories: vi.fn(() => of([tailoring, plumbing])) };
  const requestsApi = {
    create: vi.fn<(request: CreateRequestRequest) => Observable<RequestDto>>(() =>
      of(blazerRequest()),
    ),
  };
  const gate = { requireName: vi.fn(async () => true) };
  const photos = {
    prepare: vi.fn(async (blob: Blob) => blob),
    upload: vi.fn(async () => requestPhoto),
  };
  const nav = { navigateForward: vi.fn(async () => true) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  const picked = { data: { city: pune, locality: vimanNagar }, role: 'picked' };
  const modals = {
    create: vi.fn(async () => ({
      present: vi.fn(async () => undefined),
      onDidDismiss: vi.fn(async () => picked),
    })),
  };
  TestBed.configureTestingModule({
    imports: [AskPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: KEY_VALUE_STORAGE, useValue: storage },
      { provide: CatalogApi, useValue: catalogApi },
      { provide: RequestsApi, useValue: requestsApi },
      { provide: Session, useValue: { signedIn: signal(options.signedIn ?? true) } },
      { provide: AuthGate, useValue: gate },
      { provide: PhotoUploader, useValue: photos },
      { provide: NavController, useValue: nav },
      { provide: ToastController, useValue: toasts },
      { provide: ModalController, useValue: modals },
    ],
  });
  await TestBed.inject(AreaStore).ready();
  const fixture = TestBed.createComponent(AskPage);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const m = TestBed.inject(MESSAGES);
  return { fixture, element, m, storage, catalogApi, requestsApi, gate, photos, nav, toasts, modals };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
  // Promise chains in the page (upload, post) settle over a few turns.
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  fixture.detectChanges();
  await fixture.whenStable();
}

function emit(element: Element | null, event: string, value: unknown) {
  if (!element) throw new Error(`Nothing to send ${event} to`);
  element.dispatchEvent(new CustomEvent(event, { detail: { value }, bubbles: true }));
}

function typeTitle(element: HTMLElement, value: string) {
  emit(element.querySelector('ion-textarea.what'), 'ionInput', value);
}

function post(element: HTMLElement) {
  element.querySelector<HTMLElement>('ion-footer ion-button')?.click();
}

function pickFile(element: HTMLElement, file: File) {
  const input = element.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) throw new Error('No file input');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

function errorTexts(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('.field-error'))
    .map((error) => error.textContent?.trim() ?? '')
    .filter(Boolean);
}

const photoFile = () => new File([new Uint8Array(512)], 'blazer.jpg', { type: 'image/jpeg' });

describe('AskPage', () => {
  beforeEach(() => {
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:preview'),
      revokeObjectURL: vi.fn(),
    });
  });

  it('suggests a category from what was typed and posts the request in the browsing area', async () => {
    const { fixture, element, m, requestsApi, gate, nav, toasts, storage } = await render();
    expect(element.querySelector('ion-item[button]')?.textContent).toContain('Baner, Pune');

    typeTitle(element, TITLE);
    await stable(fixture);
    expect(element.textContent).toContain(m.ask.categorySuggested);
    expect(storage.values.get(ASK_DRAFT_KEY)).toContain(TITLE);

    post(element);
    await stable(fixture);
    expect(gate.requireName).toHaveBeenCalledWith('post');
    expect(requestsApi.create).toHaveBeenCalledWith({
      clientRef: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: TITLE,
      body: '',
      categoryId: tailoring.id,
      localityId: baner.id,
      urgency: 'this_week',
      budgetInr: null,
      photoId: null,
    });
    expect(nav.navigateForward).toHaveBeenCalledWith(['/requests', blazerRequest().id]);
    expect(toasts.create).toHaveBeenCalledWith(expect.objectContaining({ message: m.ask.posted }));
    expect(storage.values.has(ASK_DRAFT_KEY)).toBe(false);
  });

  it('asks for a longer title and sends nothing', async () => {
    const { fixture, element, m, requestsApi, gate } = await render();
    typeTitle(element, 'Tailor');
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.ask.errors.title]);
    expect(gate.requireName).not.toHaveBeenCalled();
    expect(requestsApi.create).not.toHaveBeenCalled();

    typeTitle(element, TITLE);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([]);
  });

  it('keeps the category, area, urgency and budget the person chose', async () => {
    const { fixture, element, m, requestsApi, modals } = await render();
    typeTitle(element, TITLE);
    await stable(fixture);
    emit(element.querySelector('ion-select'), 'ionChange', '');
    emit(element.querySelector('ion-segment'), 'ionChange', 'today');
    element.querySelector<HTMLElement>('ion-item[button]')?.click();
    // The picker loads lazily.
    await vi.waitFor(() => expect(element.textContent).toContain('Viman Nagar, Pune'));
    expect(modals.create).toHaveBeenCalledWith(
      expect.objectContaining({ componentProps: expect.objectContaining({ pickFor: 'request' }) }),
    );
    await stable(fixture);
    expect(element.textContent).not.toContain(m.ask.categorySuggested);

    const addBudget = Array.from(element.querySelectorAll<HTMLElement>('.add ion-button')).find(
      (button) => button.textContent?.includes(m.ask.addBudget),
    );
    addBudget?.click();
    await stable(fixture);
    emit(element.querySelector('.budget ion-input'), 'ionInput', '1,500');

    post(element);
    await stable(fixture);
    expect(requestsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: null,
        localityId: vimanNagar.id,
        urgency: 'today',
        budgetInr: 1500,
      }),
    );
  });

  it('refuses a budget that is not whole rupees', async () => {
    const { fixture, element, m, requestsApi } = await render({
      draft: draft({ title: TITLE, budget: '15.50' }),
    });
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.ask.errors.budget]);
    expect(requestsApi.create).not.toHaveBeenCalled();
  });

  it('stops, keeping the draft, when sign-in or the name step is closed', async () => {
    const { fixture, element, requestsApi, gate, storage } = await render({ signedIn: false });
    gate.requireName.mockResolvedValue(false);
    typeTitle(element, TITLE);
    await stable(fixture);
    post(element);
    await stable(fixture);
    expect(requestsApi.create).not.toHaveBeenCalled();
    expect(storage.values.get(ASK_DRAFT_KEY)).toContain(TITLE);
  });

  it('holds a photo picked before sign-in and uploads it at Post', async () => {
    const { fixture, element, m, requestsApi, photos } = await render({ signedIn: false });
    typeTitle(element, TITLE);
    const file = photoFile();
    pickFile(element, file);
    await stable(fixture);
    expect(element.querySelector('.photo-preview')?.getAttribute('alt')).toBe(m.ask.photoAlt);
    expect(element.textContent).toContain(m.ask.photoWaiting);
    expect(photos.upload).not.toHaveBeenCalled();

    post(element);
    await stable(fixture);
    expect(photos.upload).toHaveBeenCalledWith(file, 'request_photo');
    expect(requestsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ photoId: requestPhoto.id }),
    );
  });

  it('uploads a photo at once when signed in, and tries again at Post if that failed', async () => {
    const { fixture, element, m, requestsApi, photos } = await render();
    photos.upload.mockRejectedValueOnce(apiError('network', 0));
    typeTitle(element, TITLE);
    pickFile(element, photoFile());
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.errors.networkShort]);
    expect(element.textContent).toContain(m.ask.retryPhoto);

    post(element);
    await stable(fixture);
    expect(photos.upload).toHaveBeenCalledTimes(2);
    expect(requestsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ photoId: requestPhoto.id }),
    );
  });

  it('posts without the photo once it is removed', async () => {
    const { fixture, element, m, requestsApi } = await render();
    typeTitle(element, TITLE);
    pickFile(element, photoFile());
    await stable(fixture);
    const remove = Array.from(element.querySelectorAll<HTMLElement>('ion-button')).find((button) =>
      button.textContent?.includes(m.ask.removePhoto),
    );
    remove?.click();
    await stable(fixture);
    expect(element.querySelector('.photo')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');

    post(element);
    await stable(fixture);
    expect(requestsApi.create).toHaveBeenCalledWith(expect.objectContaining({ photoId: null }));
  });

  it('says which field has offensive words', async () => {
    const { fixture, element, m, requestsApi } = await render();
    requestsApi.create.mockReturnValue(
      throwError(
        () =>
          new ApiError('invalid', 400, 'Not allowed', [{ path: 'body', message: 'Not allowed' }], {
            code: 'content_not_allowed',
          }),
      ),
    );
    typeTitle(element, TITLE);
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.ask.errors.offensive]);
  });

  it('says when the person can post again after too many requests', async () => {
    const { fixture, element, requestsApi } = await render();
    requestsApi.create.mockReturnValue(
      throwError(() => apiError('rate-limited', 429, { retryAfterSeconds: 1500 })),
    );
    typeTitle(element, TITLE);
    post(element);
    await stable(fixture);
    expect(errorTexts(element).join()).toContain('25 minutes');
  });

  it('posts the saved request once the connection is back, with the same reference', async () => {
    const { fixture, element, m, requestsApi, nav } = await render();
    requestsApi.create.mockReturnValueOnce(throwError(() => apiError('network', 0)));
    typeTitle(element, TITLE);
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.ask.errors.offline]);

    globalThis.dispatchEvent(new Event('online'));
    await stable(fixture);
    expect(requestsApi.create).toHaveBeenCalledTimes(2);
    const [first, second] = requestsApi.create.mock.calls.map(([request]) => request);
    expect(second).toEqual(first);
    expect(nav.navigateForward).toHaveBeenCalledWith(['/requests', blazerRequest().id]);
  });

  it('brings back the draft from the device', async () => {
    const { fixture, element, requestsApi } = await render({
      draft: draft({ title: TITLE, urgency: 'whenever', budget: '800', categoryId: plumbing.id }),
    });
    expect((element.querySelector('ion-textarea.what') as HTMLIonTextareaElement).value).toBe(TITLE);
    expect(element.querySelector('.budget ion-input')).not.toBeNull();

    post(element);
    await stable(fixture);
    expect(requestsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        clientRef: '0193a000-0000-7000-8000-0000000000d1',
        categoryId: plumbing.id,
        urgency: 'whenever',
        budgetInr: 800,
      }),
    );
  });
});

function draft(overrides: Partial<AskDraft>): AskDraft {
  return {
    clientRef: '0193a000-0000-7000-8000-0000000000d1',
    title: '',
    body: '',
    area: null,
    urgency: 'this_week',
    budget: null,
    photo: null,
    ...overrides,
  };
}
