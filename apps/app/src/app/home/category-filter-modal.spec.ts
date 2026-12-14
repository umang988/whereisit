import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { CatalogApi } from '@whereisit/api-client';
import { of } from 'rxjs';
import { MESSAGES } from '../i18n/messages';
import { registerIcons } from '../icons';
import { plumbing, tailoring } from '../testing/fixtures';
import { CategoryFilterModal } from './category-filter-modal';
import type { FeedCategory } from './feed-categories';

async function render(selected: FeedCategory[]) {
  registerIcons();
  const modals = { dismiss: vi.fn(async () => true) };
  TestBed.configureTestingModule({
    imports: [CategoryFilterModal],
    providers: [
      provideIonicAngular(),
      { provide: CatalogApi, useValue: { categories: () => of([tailoring, plumbing]) } },
      { provide: ModalController, useValue: modals },
    ],
  });
  const fixture = TestBed.createComponent(CategoryFilterModal);
  fixture.componentRef.setInput('selected', selected);
  await stable(fixture);
  return { fixture, modals, element: fixture.nativeElement as HTMLElement, m: TestBed.inject(MESSAGES) };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

function boxes(element: HTMLElement): HTMLIonCheckboxElement[] {
  return [...element.querySelectorAll<HTMLIonCheckboxElement>('ion-checkbox')];
}

function tick(box: HTMLIonCheckboxElement, checked: boolean) {
  box.checked = checked;
  box.dispatchEvent(new CustomEvent('ionChange', { detail: { checked, value: 'on' }, bubbles: true }));
}

function press(element: HTMLElement, label: string) {
  [...element.querySelectorAll<HTMLElement>('ion-button')].find((b) => b.textContent?.trim() === label)?.click();
}

describe('CategoryFilterModal', () => {
  it('starts from the current choice and closes with the categories ticked', async () => {
    const { fixture, element, modals, m } = await render([{ id: tailoring.id, name: tailoring.name }]);
    const [all, tailor, plumber] = boxes(element);
    expect(all.textContent?.trim()).toBe(m.categoryFilter.all);
    expect([all.checked, tailor.checked, plumber.checked]).toEqual([false, true, false]);

    tick(plumber, true);
    await stable(fixture);
    press(element, m.categoryFilter.done);
    expect(modals.dismiss).toHaveBeenCalledWith(
      [
        { id: tailoring.id, name: tailoring.name },
        { id: plumbing.id, name: plumbing.name },
      ],
      'done',
    );
  });

  it('goes back to every category with "All categories"', async () => {
    const { fixture, element, modals, m } = await render([{ id: tailoring.id, name: tailoring.name }]);
    tick(boxes(element)[0], true);
    await stable(fixture);
    expect(boxes(element).map((b) => b.checked)).toEqual([true, false, false]);
    press(element, m.categoryFilter.done);
    expect(modals.dismiss).toHaveBeenCalledWith([], 'done');
  });
});
