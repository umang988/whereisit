import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/provide';
import { RequestsApi } from '@whereisit/api-client';
import type { MeDto, RequestDto } from '@whereisit/shared-models';
import { type Observable, of, throwError } from 'rxjs';
import { Session } from '../auth/session';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { apiError, asha, blazerRequest } from '../testing/fixtures';
import { RequestDetailPage } from './request-detail-page';

async function render(answer: () => Observable<RequestDto>, me: MeDto | null = null) {
  registerIcons();
  const requestsApi = { byId: vi.fn(answer) };
  TestBed.configureTestingModule({
    imports: [RequestDetailPage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: RequestsApi, useValue: requestsApi },
      { provide: Session, useValue: { user: signal(me) } },
    ],
  });
  const fixture = TestBed.createComponent(RequestDetailPage);
  fixture.componentRef.setInput('id', blazerRequest().id);
  await stable(fixture);
  return {
    fixture,
    requestsApi,
    element: fixture.nativeElement as HTMLElement,
    m: TestBed.inject(MESSAGES),
  };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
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
    expect(element.textContent).toContain('People near Baner can suggest places here.');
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

  it('tells the asker the request is theirs', async () => {
    const { element, m } = await render(() => of(blazerRequest()), asha);
    expect(element.textContent).toContain(m.request.yours);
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
});
