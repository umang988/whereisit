import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { RequestsApi, SuggestionsApi } from '@whereisit/api-client';
import type { MeDto, RequestDto, SuggestionDto, SuggestionVoteDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { AuthGate } from '../auth/auth-gate';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { apiError, arjun, asha, blazerRequest, lakshmiSuggestion } from '../testing/fixtures';
import { RequestDetailPage } from './request-detail-page';

/** Meera, signed in with a verified phone, who didn't ask. */
const meera: MeDto = {
  ...asha,
  id: '0193a000-0000-7000-8000-0000000000a3',
  displayName: 'Meera Joshi',
  phone: { masked: '+91 ••••• •5678', verifiedAt: '2026-11-01T10:00:00.000Z' },
};

const advice = lakshmiSuggestion({
  id: '0193a000-0000-7000-8000-0000000000d0',
  body: 'Try the tailors on the lane behind Baner market, most do it in two days.',
  place: null,
  knowledgeSource: 'heard',
  affiliation: 'none',
  author: { ...arjun, id: '0193a000-0000-7000-8000-0000000000a4', displayName: 'Ravi', homeCity: null },
  trust: { distance: null, confirmedSuggestions: 0 },
  helpfulCount: 0,
});

interface Options {
  me?: MeDto | null;
  suggestions?: () => Observable<SuggestionDto[]>;
  vote?: () => Observable<SuggestionVoteDto>;
  /** What the sign-in gate does; signs Meera in by default. */
  gate?: () => Promise<boolean>;
}

async function render(answer: () => Observable<RequestDto>, options: Options = {}) {
  registerIcons();
  const requestsApi = { byId: vi.fn(answer) };
  const suggestionsApi = {
    forRequest: vi.fn(options.suggestions ?? (() => of([] as SuggestionDto[]))),
    markHelpful: vi.fn(options.vote ?? (() => of({ helpfulCount: 3, helpfulByViewer: true }))),
    unmarkHelpful: vi.fn(options.vote ?? (() => of({ helpfulCount: 2, helpfulByViewer: false }))),
  };
  const user = signal(options.me ?? null);
  const session = { user, signedIn: () => user() !== null };
  const gate = {
    requireVerifiedPhone: vi.fn(
      options.gate ??
        (async () => {
          user.set(meera);
          return true;
        }),
    ),
  };
  const nav = { navigateForward: vi.fn(async () => true) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  TestBed.configureTestingModule({
    imports: [RequestDetailPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: RequestsApi, useValue: requestsApi },
      { provide: SuggestionsApi, useValue: suggestionsApi },
      { provide: Session, useValue: session },
      { provide: AuthGate, useValue: gate },
      { provide: NavController, useValue: nav },
      { provide: ToastController, useValue: toasts },
    ],
  });
  const fixture = TestBed.createComponent(RequestDetailPage);
  fixture.componentRef.setInput('id', blazerRequest().id);
  await stable(fixture);
  return {
    fixture,
    requestsApi,
    suggestionsApi,
    gate,
    nav,
    toasts,
    page: fixture.componentInstance,
    element: fixture.nativeElement as HTMLElement,
    m: TestBed.inject(MESSAGES),
  };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

/** Text as read out, without the template's line breaks. */
function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function cards(element: HTMLElement): HTMLElement[] {
  return Array.from(element.querySelectorAll<HTMLElement>('wi-suggestion-card'));
}

/** Ionic keeps the button's ARIA state on its inner button once it has loaded. */
function pressed(button: HTMLElement): string | null {
  return (
    button.shadowRoot?.querySelector('button')?.getAttribute('aria-pressed') ??
    button.getAttribute('aria-pressed')
  );
}

function helpfulButton(card: HTMLElement): HTMLElement {
  const button = card.querySelector<HTMLElement>('ion-button.helpful');
  if (!button) throw new Error('No Helpful button');
  return button;
}

describe('RequestDetailPage', () => {
  it('shows the request, who asked, and that no suggestions have come in yet', async () => {
    const moved = new Date();
    moved.setDate(1);
    moved.setMonth(moved.getMonth() - 2);
    const inCitySince = `${moved.getFullYear()}-${String(moved.getMonth() + 1).padStart(2, '0')}`;
    const request = blazerRequest();
    const { element, requestsApi, m } = await render(() =>
      of({ ...request, author: { ...request.author, inCitySince } }),
    );
    expect(requestsApi.byId).toHaveBeenCalledWith(blazerRequest().id);
    expect(element.querySelector('h2.title')?.textContent).toContain(
      'Tailor who can alter a blazer by Friday',
    );
    expect(element.querySelector('.meta')?.textContent).toContain('Baner · 1 h ago');
    expect(element.querySelector('.author')?.textContent).toContain('Asha Rao, new to Pune (2 months)');
    const facts = element.querySelector('.facts')?.textContent ?? '';
    expect(facts).toContain('Needed this week');
    expect(facts).toContain('Tailoring and alterations');
    expect(facts).toContain('Budget about ₹1,500');
    expect(element.querySelector('.body')?.textContent).toContain('Sleeves need shortening.');
    expect(element.querySelector('img.photo')?.getAttribute('alt')).toBe(
      'Photo with the request: Tailor who can alter a blazer by Friday',
    );
    expect(element.textContent).toContain(m.request.suggestions(0));
    expect(element.textContent).toContain(m.request.beFirst);
    expect(element.textContent).not.toContain(m.request.yours);
  });

  it('leaves out what the request does not have', async () => {
    const { element } = await render(() =>
      of(blazerRequest({ body: null, category: null, budgetInr: null, photo: null })),
    );
    expect(element.querySelector('.body')).toBeNull();
    expect(element.querySelector('img.photo')).toBeNull();
    expect(element.querySelectorAll('.facts li')).toHaveLength(1);
  });

  it('tells the asker the request is theirs, and that locals can suggest here', async () => {
    const { element, m } = await render(() => of(blazerRequest()), { me: asha });
    expect(element.textContent).toContain(m.request.yours);
    expect(element.textContent).toContain('People near Baner can suggest places here.');
    expect(element.querySelector('ion-footer')).toBeNull();
  });

  it('says a removed or unknown request is not there', async () => {
    const { element, m } = await render(() => throwError(() => apiError('not-found', 404)));
    expect(element.textContent).toContain(m.request.notFound.title);
    expect(element.textContent).toContain(m.request.backHome);
  });

  it('offers a retry when the request could not load', async () => {
    let fail = true;
    const { fixture, element, requestsApi } = await render(() =>
      fail ? throwError(() => apiError('network', 0)) : of(blazerRequest()),
    );
    expect(element.querySelector('wi-error-state')?.textContent).toContain("You're offline");
    fail = false;
    element.querySelector<HTMLElement>('wi-error-state ion-button')?.click();
    await stable(fixture);
    expect(requestsApi.byId).toHaveBeenCalledTimes(2);
    expect(element.querySelector('h2.title')).not.toBeNull();
  });

  describe('suggestions', () => {
    const owner = lakshmiSuggestion({
      affiliation: 'owner_or_staff',
      author: { ...arjun, bornHere: true },
      trust: { distance: 'under_5km', confirmedSuggestions: 2 },
      place: { ...lakshmiSuggestion().place!, confirmationsCount: 4 },
    });

    it('lists them best first, each with its place, trust line and actions', async () => {
      const { element, suggestionsApi, m } = await render(() => of(blazerRequest({ suggestionsCount: 2 })), {
        suggestions: () => of([owner, advice]),
      });
      expect(suggestionsApi.forRequest).toHaveBeenCalledWith(blazerRequest().id);
      expect(element.textContent).toContain(m.request.suggestions(2));
      const [first, second] = cards(element);

      // The connection comes first, before what they said.
      expect(first.firstElementChild?.textContent).toContain('Owner or staff');
      const place = first.querySelector('a.place');
      expect(place?.getAttribute('href')).toBe(`/places/${owner.place?.id}`);
      expect(text(place)).toBe('Lakshmi Tailors, Baner · 350 m');
      expect(text(first.querySelector('.body'))).toBe(owner.body);
      expect(text(first.querySelector('wi-trust-line .line'))).toBe(
        'Arjun Kale lives 2 to 5 km away, born and raised in Pune, goes there regularly',
      );
      expect(text(first.querySelector('wi-trust-line .confirmed'))).toBe('2 confirmed suggestions');
      expect(text(first.querySelector('.confirmations'))).toBe('Confirmed by 4 people');
      expect(text(helpfulButton(first))).toBe('Helpful (2)');
      expect(pressed(helpfulButton(first))).toBe('false');
      const links = [...first.querySelectorAll<HTMLIonButtonElement>('ion-button')].map((b) => b.href);
      expect(links).toContain('tel:+912025678901');
      expect(text(first)).toContain(m.place.directions);

      // Advice: no place, no distance band, nothing to call.
      expect(second.querySelector('a.place')).toBeNull();
      expect(second.querySelector('.affiliation')).toBeNull();
      expect(text(second.querySelector('wi-trust-line .line'))).toBe('Ravi, heard it from a friend');
      expect(second.querySelector('wi-trust-line .confirmed')).toBeNull();
      expect(text(second)).not.toContain(m.place.call);
    });

    it('shows a suggestion of their own without Helpful', async () => {
      const { element, m } = await render(() => of(blazerRequest()), {
        me: { ...meera, id: arjun.id },
        suggestions: () => of([lakshmiSuggestion()]),
      });
      const [card] = cards(element);
      expect(card.querySelector('ion-button.helpful')).toBeNull();
      expect(text(card.querySelector('.yours'))).toBe(
        `${m.suggestion.yours} · 2 people found this helpful`,
      );
    });

    it('offers a retry when they could not load', async () => {
      let fail = true;
      const { fixture, element, m } = await render(() => of(blazerRequest()), {
        suggestions: () => (fail ? throwError(() => apiError('server', 500)) : of([advice])),
      });
      expect(element.textContent).toContain(m.request.suggestionsFailed);
      fail = false;
      element.querySelector<HTMLElement>('.suggestions-error ion-button')?.click();
      await stable(fixture);
      expect(cards(element)).toHaveLength(1);
    });

    it('marks one helpful at once, and keeps what the API counted', async () => {
      const { fixture, element, suggestionsApi, gate } = await render(() => of(blazerRequest()), {
        me: meera,
        suggestions: () => of([lakshmiSuggestion()]),
        vote: () => of({ helpfulCount: 5, helpfulByViewer: true }),
      });
      helpfulButton(cards(element)[0]).click();
      await stable(fixture);
      expect(gate.requireVerifiedPhone).toHaveBeenCalledWith('vote');
      expect(suggestionsApi.markHelpful).toHaveBeenCalledWith(lakshmiSuggestion().id);
      const button = helpfulButton(cards(element)[0]);
      expect(text(button)).toBe('Helpful (5)');
      await vi.waitFor(() => expect(pressed(button)).toBe('true'));
      // Only signing in just now reads the list again.
      expect(suggestionsApi.forRequest).toHaveBeenCalledTimes(1);
    });

    it('takes a mark back', async () => {
      const { fixture, element, suggestionsApi } = await render(() => of(blazerRequest()), {
        me: meera,
        suggestions: () => of([lakshmiSuggestion({ helpfulByViewer: true, helpfulCount: 3 })]),
        vote: () => of({ helpfulCount: 2, helpfulByViewer: false }),
      });
      helpfulButton(cards(element)[0]).click();
      await stable(fixture);
      expect(suggestionsApi.unmarkHelpful).toHaveBeenCalledWith(lakshmiSuggestion().id);
      expect(text(helpfulButton(cards(element)[0]))).toBe('Helpful (2)');
    });

    it('puts the mark back and says so when the API refuses', async () => {
      const { fixture, element, toasts, m } = await render(() => of(blazerRequest()), {
        me: meera,
        suggestions: () => of([lakshmiSuggestion()]),
        vote: () => throwError(() => apiError('forbidden', 403, { code: 'own_suggestion' })),
      });
      helpfulButton(cards(element)[0]).click();
      await stable(fixture);
      const button = helpfulButton(cards(element)[0]);
      expect(text(button)).toBe('Helpful (2)');
      expect(pressed(button)).toBe('false');
      expect(toasts.create).toHaveBeenCalledWith(
        expect.objectContaining({ message: m.suggestion.voteFailed }),
      );
    });

    it('asks a visitor to sign in first, and changes nothing if they stop', async () => {
      const { fixture, element, suggestionsApi } = await render(() => of(blazerRequest()), {
        suggestions: () => of([lakshmiSuggestion()]),
        gate: async () => false,
      });
      helpfulButton(cards(element)[0]).click();
      await stable(fixture);
      expect(suggestionsApi.markHelpful).not.toHaveBeenCalled();
      expect(text(helpfulButton(cards(element)[0]))).toBe('Helpful (2)');
    });

    it('after signing in, marks it unless they had already', async () => {
      let markedBefore = false;
      const { fixture, element, suggestionsApi } = await render(() => of(blazerRequest()), {
        suggestions: () => of([lakshmiSuggestion({ helpfulByViewer: markedBefore })]),
      });
      markedBefore = true;
      helpfulButton(cards(element)[0]).click();
      await stable(fixture);
      expect(suggestionsApi.forRequest).toHaveBeenCalledTimes(2);
      expect(suggestionsApi.markHelpful).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(pressed(helpfulButton(cards(element)[0]))).toBe('true'));
    });

    it('invites others to suggest a place', async () => {
      const { fixture, element, nav, m } = await render(() => of(blazerRequest()));
      const footer = element.querySelector('ion-footer');
      expect(text(footer)).toBe(m.request.suggest);
      footer?.querySelector<HTMLElement>('ion-button')?.click();
      await stable(fixture);
      expect(nav.navigateForward).toHaveBeenCalledWith(['/requests', blazerRequest().id, 'suggest']);
    });

    it('stops inviting suggestions once the request is closed', async () => {
      const { element } = await render(() => of(blazerRequest({ status: 'closed' })));
      expect(element.querySelector('ion-footer')).toBeNull();
    });

    it('reads them again on coming back, to show a new one', async () => {
      const { fixture, page, suggestionsApi } = await render(() => of(blazerRequest()));
      page.ionViewWillEnter();
      page.ionViewWillEnter();
      await stable(fixture);
      expect(suggestionsApi.forRequest).toHaveBeenCalledTimes(2);
    });
  });
});
