import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/provide';
import { registerIcons } from '../icons';
import { TabsPage } from './tabs-page';

describe('TabsPage', () => {
  it('shows five labelled tabs with Ask in the centre', async () => {
    registerIcons();
    TestBed.configureTestingModule({
      imports: [TabsPage],
      providers: [provideIonicAngular(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(TabsPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const tabs = Array.from(element.querySelectorAll('ion-tab-button'));
    expect(tabs.map((tab) => tab.getAttribute('tab'))).toEqual([
      'home',
      'explore',
      'ask',
      'activity',
      'profile',
    ]);
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      'Home',
      'Explore',
      'Ask',
      'Activity',
      'Profile',
    ]);
    expect(tabs[2].classList).toContain('ask');
    // Icons are decoration; the visible label names each tab.
    expect(
      element.querySelectorAll('ion-tab-button ion-icon:not([aria-hidden="true"])'),
    ).toHaveLength(0);
  });
});
