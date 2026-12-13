import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ApiError, UsersApi } from '@whereisit/api-client';
import type { AreaDto, MeDto } from '@whereisit/shared-models';
import { of, throwError } from 'rxjs';
import { AreaPickerPage } from '../area/area-picker-page';
import { apiError, asha, banerArea } from '../testing/fixtures';
import { ProfileForm } from './profile-form';

/** Someone who has just signed in for the first time. */
const newcomer: MeDto = {
  ...asha,
  displayName: null,
  homeArea: null,
  inCitySince: null,
  bornHere: false,
};

async function render(user: MeDto, defaultArea: AreaDto | null = null) {
  const picker = {
    present: vi.fn(async () => undefined),
    onDidDismiss: vi.fn(async () => ({ data: banerArea, role: 'picked' })),
  };
  const modals = { create: vi.fn(async () => picker) };
  const usersApi = { updateProfile: vi.fn(() => of(asha)) };
  TestBed.configureTestingModule({
    imports: [ProfileForm],
    providers: [
      provideIonicAngular(),
      { provide: ModalController, useValue: modals },
      { provide: UsersApi, useValue: usersApi },
    ],
  });
  const fixture = TestBed.createComponent(ProfileForm);
  fixture.componentRef.setInput('user', user);
  fixture.componentRef.setInput('defaultArea', defaultArea);
  fixture.componentRef.setInput('submitLabel', 'Save');
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, element, modals, picker, usersApi, saved };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

/** An Ionic event: like Ionic's own, it bubbles to the elements around it. */
function emit(element: Element | null | undefined, event: string, value: unknown) {
  element?.dispatchEvent(new CustomEvent(event, { detail: { value }, bubbles: true }));
}

function submit(element: HTMLElement) {
  element.querySelector('form')?.dispatchEvent(new Event('submit'));
}

function errors(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('.field-error'))
    .map((e) => e.textContent?.trim() ?? '')
    .filter(Boolean);
}

describe('ProfileForm', () => {
  it('starts from the saved profile and saves it whole', async () => {
    const { fixture, element, usersApi, saved } = await render(asha);
    expect(element.querySelector('ion-input.name')?.getAttribute('autocomplete')).toBe('name');
    expect(element.querySelector('.area')?.textContent).toContain('Baner, Pune');
    expect(element.querySelector('.question')?.textContent).toContain(
      'How long have you lived in Pune?',
    );

    submit(element);
    await vi.waitFor(() => expect(saved).toHaveBeenCalledWith(asha));
    expect(usersApi.updateProfile).toHaveBeenCalledWith({
      displayName: 'Asha Rao',
      homeLocalityId: banerArea.locality.id,
      inCitySince: '2024-06',
      bornHere: false,
    });
    await stable(fixture);
    expect(errors(element)).toEqual([]);
  });

  it('tidies the name and asks for one at least 2 characters long', async () => {
    const { fixture, element, usersApi } = await render(newcomer);
    emit(element.querySelector('ion-input.name'), 'ionInput', '  A ');
    submit(element);
    await stable(fixture);
    expect(errors(element)).toEqual(['Enter your name, at least 2 characters.']);
    expect(usersApi.updateProfile).not.toHaveBeenCalled();

    emit(element.querySelector('ion-input.name'), 'ionInput', '  Asha   Rao ');
    submit(element);
    await vi.waitFor(() =>
      expect(usersApi.updateProfile).toHaveBeenCalledWith({
        displayName: 'Asha Rao',
        homeLocalityId: null,
        inCitySince: null,
        bornHere: false,
      }),
    );
  });

  it('offers the browsing area as the home area', async () => {
    const { element } = await render(newcomer, banerArea);
    expect(element.querySelector('.area')?.textContent).toContain('Baner, Pune');
  });

  it('asks how long only once a home area is chosen', async () => {
    const { fixture, element, modals } = await render(newcomer);
    expect(element.querySelector('.area')?.textContent).toContain('Not set');
    expect(element.querySelector('ion-radio-group')).toBeNull();

    element.querySelector<HTMLElement>('.area ion-item')?.click();
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('ion-radio-group')).not.toBeNull();
    });
    expect(modals.create).toHaveBeenCalledWith({
      component: AreaPickerPage,
      componentProps: { mode: 'pick', selected: null },
    });
    expect(element.querySelector('.area')?.textContent).toContain('Baner, Pune');
    expect(element.querySelector('.question')?.textContent).toContain(
      'How long have you lived in Pune?',
    );
  });

  it('needs the month and year for someone who moved here', async () => {
    const { fixture, element, usersApi, saved } = await render({
      ...asha,
      inCitySince: null,
    });
    emit(element.querySelector('ion-radio-group'), 'ionChange', 'moved');
    await stable(fixture);
    submit(element);
    await stable(fixture);
    expect(errors(element)).toEqual(['Choose the month and year you moved here.']);

    const [month, year] = Array.from(element.querySelectorAll('.since ion-select'));
    emit(month, 'ionChange', 3);
    emit(year, 'ionChange', 2025);
    submit(element);
    await vi.waitFor(() => expect(saved).toHaveBeenCalled());
    expect(usersApi.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ inCitySince: '2025-03', bornHere: false }),
    );
  });

  it('refuses a month in the future', async () => {
    const { fixture, element, usersApi } = await render(asha);
    const [month, year] = Array.from(element.querySelectorAll('.since ion-select'));
    emit(month, 'ionChange', 12);
    emit(year, 'ionChange', new Date().getFullYear() + 1);
    submit(element);
    await stable(fixture);
    expect(errors(element)).toEqual(["That's in the future. Choose a past month."]);
    expect(usersApi.updateProfile).not.toHaveBeenCalled();
  });

  it('sends born and raised without a month', async () => {
    const { fixture, element, usersApi } = await render(asha);
    emit(element.querySelector('ion-radio-group'), 'ionChange', 'born-here');
    await stable(fixture);
    expect(element.querySelector('.since')).toBeNull();
    submit(element);
    await vi.waitFor(() =>
      expect(usersApi.updateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ inCitySince: null, bornHere: true }),
      ),
    );
  });

  it('shows the server refusing the home area against that field', async () => {
    const { fixture, element, usersApi, saved } = await render(asha);
    usersApi.updateProfile.mockReturnValue(
      throwError(
        () =>
          new ApiError('invalid', 400, 'Invalid request', [
            { path: 'homeLocalityId', message: 'Choose an area from the list' },
          ]),
      ),
    );
    submit(element);
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(errors(element)).toEqual(['That area is no longer available. Choose another.']);
    });
    expect(saved).not.toHaveBeenCalled();
  });

  it('says when it could not save', async () => {
    const { fixture, element, usersApi } = await render(asha);
    usersApi.updateProfile.mockReturnValue(throwError(() => apiError('network', 0)));
    submit(element);
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(errors(element)).toHaveLength(1);
    });
  });
});
