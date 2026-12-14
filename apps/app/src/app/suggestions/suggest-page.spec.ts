import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular/modal-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { ApiError, PlacesApi, RequestsApi, SuggestionsApi } from '@whereisit/api-client';
import type {
  CreateSuggestionRequest,
  MeDto,
  NearbyPlaceDto,
  RequestDto,
  SearchPlacesQuery,
  SuggestionDto,
} from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import {
  apiError,
  asha,
  baner,
  blazerRequest,
  lakshmiSuggestion,
  lakshmiTailors,
  MemoryStorage,
  nearbyLakshmi,
  tailoring,
} from '../testing/fixtures';
import { SUGGEST_DRAFTS_KEY, type SuggestDraft } from './suggest-draft';
import { SEARCH_DELAY_MS, SuggestPage } from './suggest-page';

const REQUEST_ID = blazerRequest().id;
const BODY = 'Mr Rao does blazers well, ask for him.';

/** Meera, signed in with a verified phone, who didn't ask. */
const meera: MeDto = {
  ...asha,
  id: '0193a000-0000-7000-8000-0000000000a3',
  displayName: 'Meera Joshi',
  phone: { masked: '+91 ••••• •5678', verifiedAt: '2026-11-01T10:00:00.000Z' },
};

const shoeMart: NearbyPlaceDto = nearbyLakshmi({
  id: '0193a000-0000-7000-8000-0000000000b2',
  name: 'Rao Alterations',
  distanceMeters: 800,
});

interface Options {
  request?: () => Observable<RequestDto>;
  existing?: SuggestionDto[];
  search?: (query: SearchPlacesQuery) => Observable<NearbyPlaceDto[]>;
  create?: (requestId: string, input: CreateSuggestionRequest) => Observable<SuggestionDto>;
  draft?: SuggestDraft;
  me?: MeDto | null;
  picked?: { data: unknown; role: string };
}

async function render(options: Options = {}) {
  registerIcons();
  const storage = new MemoryStorage(
    options.draft ? { [SUGGEST_DRAFTS_KEY]: JSON.stringify({ [REQUEST_ID]: options.draft }) } : {},
  );
  const requestsApi = { byId: vi.fn(options.request ?? (() => of(blazerRequest()))) };
  const suggestionsApi = {
    forRequest: vi.fn(() => of(options.existing ?? [])),
    create: vi.fn(options.create ?? (() => of(lakshmiSuggestion()))),
  };
  const placesApi = { search: vi.fn(options.search ?? (() => of([nearbyLakshmi(), shoeMart]))) };
  const gate = {
    requireVerifiedPhone: vi.fn(async () => true),
    requireName: vi.fn(async () => true),
  };
  const nav = { navigateBack: vi.fn(async () => true) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  const modals = {
    create: vi.fn(async () => ({
      present: vi.fn(async () => undefined),
      onDidDismiss: vi.fn(async () => options.picked ?? { data: null, role: 'cancel' }),
    })),
  };
  TestBed.configureTestingModule({
    imports: [SuggestPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: KEY_VALUE_STORAGE, useValue: storage },
      { provide: RequestsApi, useValue: requestsApi },
      { provide: SuggestionsApi, useValue: suggestionsApi },
      { provide: PlacesApi, useValue: placesApi },
      { provide: Session, useValue: { user: signal(options.me === undefined ? meera : options.me) } },
      { provide: AuthGate, useValue: gate },
      { provide: NavController, useValue: nav },
      { provide: ToastController, useValue: toasts },
      { provide: ModalController, useValue: modals },
    ],
  });
  const fixture = TestBed.createComponent(SuggestPage);
  fixture.componentRef.setInput('id', REQUEST_ID);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  const m = TestBed.inject(MESSAGES);
  return { fixture, element, m, storage, suggestionsApi, placesApi, gate, nav, toasts, modals };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
  // Promise chains in the page (draft, search, post) settle over a few turns.
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  fixture.detectChanges();
  await fixture.whenStable();
}

function emit(element: Element | null, event: string, value: unknown) {
  if (!element) throw new Error(`Nothing to send ${event} to`);
  element.dispatchEvent(new CustomEvent(event, { detail: { value }, bubbles: true }));
}

/** Text as read out, without the template's line breaks. */
function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function results(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('.results ion-item')).map(text);
}

function chooseResult(element: HTMLElement, name: string) {
  const item = Array.from(element.querySelectorAll<HTMLElement>('.results ion-item')).find((i) =>
    text(i).startsWith(name),
  );
  if (!item) throw new Error(`No result "${name}"`);
  item.click();
}

function label(element: HTMLElement): string | undefined {
  return element.querySelector<HTMLIonTextareaElement>('ion-textarea')?.label;
}

function write(element: HTMLElement, value: string) {
  emit(element.querySelector('ion-textarea'), 'ionInput', value);
}

function how(element: HTMLElement, value: string) {
  emit(element.querySelector('ion-radio-group[aria-labelledby="how-heading"]'), 'ionChange', value);
}

function connected(element: HTMLElement, value: string) {
  emit(element.querySelector('ion-radio-group[aria-labelledby="connected-heading"]'), 'ionChange', value);
}

function post(element: HTMLElement) {
  element.querySelector<HTMLElement>('ion-footer ion-button')?.click();
}

function errorTexts(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('.field-error'))
    .map((error) => text(error))
    .filter(Boolean);
}

function savedDrafts(storage: MemoryStorage): Record<string, SuggestDraft> {
  return JSON.parse(storage.values.get(SUGGEST_DRAFTS_KEY) ?? '{}') as Record<string, SuggestDraft>;
}

describe('SuggestPage', () => {
  it('offers places nearby in the request category, marking one already suggested', async () => {
    const { element, placesApi, m } = await render({ existing: [lakshmiSuggestion()] });
    expect(text(element.querySelector('.for'))).toBe(`For: ${blazerRequest().title}`);
    expect(placesApi.search).toHaveBeenCalledWith({ ...baner.centroid, categoryId: tailoring.id, limit: 6 });
    expect(text(element.querySelector('.results-heading'))).toBe(m.suggest.nearby(tailoring.name));
    expect(results(element)).toEqual([
      `Lakshmi Tailors Tailoring and alterations · Baner · 350 m ${m.suggest.alreadyHere}`,
      'Rao Alterations Tailoring and alterations · Baner · 800 m',
    ]);
    expect(element.textContent).toContain(m.suggest.addPlace);
    expect(element.textContent).toContain(m.suggest.placeOptional);
  });

  it('searches by name after a pause in typing', async () => {
    const { fixture, element, placesApi, m } = await render({
      search: (query) => of(query.q === 'Rao' ? [shoeMart] : []),
    });
    emit(element.querySelector('ion-searchbar'), 'ionInput', 'R');
    emit(element.querySelector('ion-searchbar'), 'ionInput', 'Rao');
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS + 50));
    await stable(fixture);
    expect(placesApi.search).toHaveBeenLastCalledWith({ ...baner.centroid, q: 'Rao', limit: 6 });
    expect(placesApi.search).toHaveBeenCalledTimes(2); // the category list, then "Rao"
    expect(results(element)).toEqual(['Rao Alterations Tailoring and alterations · Baner · 800 m']);
    expect(element.querySelector('.results-heading')).toBeNull();

    emit(element.querySelector('ion-searchbar'), 'ionInput', 'Zzz tailors');
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS + 50));
    await stable(fixture);
    expect(element.textContent).toContain(m.suggest.noResults('Zzz tailors'));
  });

  it('posts a place with why, how they know and their connection, then goes back to the request', async () => {
    const { fixture, element, m, suggestionsApi, gate, nav, toasts, storage } = await render();
    chooseResult(element, 'Rao Alterations');
    await stable(fixture);
    expect(text(element.querySelector('.chosen'))).toContain('Rao Alterations');
    expect(element.querySelector('.results')).toBeNull();
    expect(label(element)).toBe(m.suggest.why);
    expect(text(element.querySelector('ion-radio-group[aria-labelledby="how-heading"]'))).toContain(
      'I go there regularly',
    );

    write(element, BODY);
    how(element, 'once');
    connected(element, 'family_or_friend');
    await stable(fixture);
    expect(savedDrafts(storage)[REQUEST_ID]).toMatchObject({ body: BODY, knowledgeSource: 'once' });

    post(element);
    await stable(fixture);
    expect(gate.requireVerifiedPhone).toHaveBeenCalledWith('suggest');
    expect(gate.requireName).toHaveBeenCalledWith('suggest');
    const [requestId, input] = suggestionsApi.create.mock.calls[0];
    expect(requestId).toBe(REQUEST_ID);
    expect(input).toEqual({
      clientRef: expect.any(String),
      body: BODY,
      placeId: shoeMart.id,
      knowledgeSource: 'once',
      affiliation: 'family_or_friend',
    });
    expect(nav.navigateBack).toHaveBeenCalledWith(['/requests', REQUEST_ID]);
    expect(toasts.create).toHaveBeenCalledWith(expect.objectContaining({ message: m.suggest.posted }));
    expect(storage.values.has(SUGGEST_DRAFTS_KEY)).toBe(false);
  });

  it('posts advice without a place, with no question about a connection', async () => {
    const { fixture, element, m, suggestionsApi } = await render();
    expect(label(element)).toBe(m.suggest.advice);
    expect(element.querySelector('ion-radio-group[aria-labelledby="connected-heading"]')).toBeNull();
    write(element, 'Try the lane behind Baner market.');
    how(element, 'heard');
    await stable(fixture);
    post(element);
    await stable(fixture);
    expect(suggestionsApi.create.mock.calls[0][1]).toMatchObject({
      placeId: null,
      knowledgeSource: 'heard',
      affiliation: 'none',
    });
  });

  it('says what is missing before asking anyone to sign in', async () => {
    const { fixture, element, m, gate, suggestionsApi } = await render();
    chooseResult(element, 'Rao Alterations');
    await stable(fixture);
    write(element, 'Good');
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([
      m.suggest.errors.body,
      m.suggest.errors.how,
      m.suggest.errors.connected,
    ]);
    expect(gate.requireVerifiedPhone).not.toHaveBeenCalled();
    expect(suggestionsApi.create).not.toHaveBeenCalled();
  });

  it('points to the suggestion already made for the chosen place', async () => {
    const { fixture, element, m, nav, suggestionsApi } = await render({ existing: [lakshmiSuggestion()] });
    chooseResult(element, 'Lakshmi Tailors');
    await stable(fixture);
    expect(text(element.querySelector('.already'))).toContain(m.suggest.alreadySuggested);
    write(element, BODY);
    how(element, 'regular');
    connected(element, 'none');
    post(element);
    await stable(fixture);
    expect(suggestionsApi.create).not.toHaveBeenCalled();
    element.querySelector<HTMLElement>('.already ion-button')?.click();
    await stable(fixture);
    expect(nav.navigateBack).toHaveBeenCalledWith(['/requests', REQUEST_ID]);
  });

  it('adds a place that is not listed without leaving the form', async () => {
    const { fixture, element, modals } = await render({
      picked: { data: lakshmiTailors({ name: 'Sharma Darzi' }), role: 'picked' },
    });
    Array.from(element.querySelectorAll<HTMLElement>('ion-button'))
      .find((b) => b.classList.contains('add-place'))
      ?.click();
    await vi.waitFor(() => expect(modals.create).toHaveBeenCalled());
    await stable(fixture);
    expect(modals.create).toHaveBeenCalledWith(
      expect.objectContaining({ componentProps: { mode: 'pick', start: baner.centroid } }),
    );
    expect(text(element.querySelector('.chosen'))).toContain('Sharma Darzi');
    expect(text(element.querySelector('.chosen'))).toContain('Tailoring and alterations · Baner');
  });

  it('shows what the API refused next to the field', async () => {
    const refusal = new ApiError('invalid', 400, 'failed', [{ path: 'body', message: 'contact' }], {
      code: 'contact_details_not_allowed',
    });
    const { fixture, element, m } = await render({ create: () => throwError(() => refusal) });
    write(element, 'Call him on 98123 45678, he is good.');
    how(element, 'regular');
    await stable(fixture);
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.suggest.errors.contact]);
  });

  it('keeps the suggestion and posts it when the connection is back', async () => {
    let offline = true;
    const { fixture, element, m, suggestionsApi, storage } = await render({
      create: () => (offline ? throwError(() => apiError('network', 0)) : of(lakshmiSuggestion())),
    });
    write(element, BODY);
    how(element, 'regular');
    await stable(fixture);
    post(element);
    await stable(fixture);
    expect(errorTexts(element)).toEqual([m.suggest.errors.offline]);
    expect(savedDrafts(storage)[REQUEST_ID]).toMatchObject({ body: BODY });

    offline = false;
    globalThis.dispatchEvent(new Event('online'));
    await stable(fixture);
    expect(suggestionsApi.create).toHaveBeenCalledTimes(2);
    // The same reference both times, so the API posts it once.
    const [[, firstTry], [, retry]] = suggestionsApi.create.mock.calls;
    expect(retry.clientRef).toBe(firstTry.clientRef);
    expect(storage.values.has(SUGGEST_DRAFTS_KEY)).toBe(false);
  });

  it('picks up a saved draft', async () => {
    const { element, suggestionsApi, fixture } = await render({
      draft: {
        requestId: REQUEST_ID,
        clientRef: '0193a000-0000-7000-8000-0000000000e9',
        place: {
          id: shoeMart.id,
          name: shoeMart.name,
          categoryName: tailoring.name,
          localityName: 'Baner',
          confirmationsCount: 0,
        },
        body: BODY,
        knowledgeSource: 'regular',
        affiliation: 'none',
        savedAt: 1,
      },
    });
    expect(text(element.querySelector('.chosen'))).toContain('Rao Alterations');
    post(element);
    await stable(fixture);
    expect(suggestionsApi.create.mock.calls[0][1]).toEqual({
      clientRef: '0193a000-0000-7000-8000-0000000000e9',
      body: BODY,
      placeId: shoeMart.id,
      knowledgeSource: 'regular',
      affiliation: 'none',
    });
  });

  it('tells the asker this is their own request', async () => {
    const { element, m } = await render({ me: asha });
    expect(element.textContent).toContain(m.suggest.yourRequest.title);
    expect(element.querySelector('ion-footer')).toBeNull();
  });

  it('says a closed request takes no more suggestions', async () => {
    const { element, m } = await render({ request: () => of(blazerRequest({ status: 'closed' })) });
    expect(element.textContent).toContain(m.suggest.closed.title);
    expect(element.querySelector('ion-footer')).toBeNull();
  });

  it('says a removed or unknown request is not there', async () => {
    const { element, m } = await render({ request: () => throwError(() => apiError('not-found', 404)) });
    expect(element.textContent).toContain(m.request.notFound.title);
  });
});
