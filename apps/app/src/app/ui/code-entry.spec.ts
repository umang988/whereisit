import { ApplicationRef, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular/provide';
import { CodeEntry, extractCode } from './code-entry';

describe('extractCode', () => {
  it.each([
    ['123456', '123456'],
    ['123 456', '123456'],
    ['123-456', '123456'],
    ['12', '12'],
    ['1234567', '123456'],
    ['Your WhereIsIt code is 482913. It expires in 10 minutes.', '482913'],
    ['482 913 is your code', '482913'],
  ])('reads %j as %j', (raw, code) => {
    expect(extractCode(raw)).toBe(code);
  });
});

@Component({
  imports: [CodeEntry],
  template: `
    <wi-code-entry
      [sentAt]="sentAt()"
      [resendAfterSeconds]="30"
      [error]="error()"
      (submitCode)="submitted.push($event)"
      (resend)="resends = resends + 1"
    />
  `,
})
class Host {
  readonly sentAt = signal(Date.now());
  readonly error = signal('');
  readonly submitted: string[] = [];
  resends = 0;
}

async function render() {
  TestBed.configureTestingModule({ imports: [Host], providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(Host);
  const settle = async () => {
    await TestBed.inject(ApplicationRef).whenStable();
    await fixture.whenStable();
  };
  await settle();
  const element = fixture.nativeElement as HTMLElement;
  const type = (value: string) =>
    element
      .querySelector('ion-input')
      ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
  return { fixture, host: fixture.componentInstance, element, settle, type };
}

describe('CodeEntry', () => {
  afterEach(() => vi.useRealTimers());

  it('offers paste and autofill, and submits six digits on its own', async () => {
    const { host, element, type } = await render();
    const input = element.querySelector('ion-input');
    expect(input?.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input?.getAttribute('inputmode')).toBe('numeric');

    type('482');
    expect(host.submitted).toEqual([]);
    type('482 913');
    expect(host.submitted).toEqual(['482913']);
  });

  it('shows the error where screen readers announce it', async () => {
    const { host, element, settle } = await render();
    host.error.set("That code isn't right. 4 tries left.");
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('4 tries left');
  });

  it('counts down, then offers to resend', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { host, element, settle, fixture } = await render();
    expect(element.textContent).toContain('Resend in 0:30');
    vi.advanceTimersByTime(31_000);
    fixture.detectChanges();
    await settle();
    const resend = Array.from(element.querySelectorAll('ion-button')).find((b) =>
      b.textContent?.includes('Resend code'),
    );
    resend?.click();
    expect(host.resends).toBe(1);
  });
});
