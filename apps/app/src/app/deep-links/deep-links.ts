import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { appSettings } from '../app-settings';
import { parseDeepLink } from './deep-link';

/**
 * Opens links that launch the native app (custom scheme now; App Links and
 * Universal Links once the domain exists). On the web the URL is already the
 * deep link and the router handles it.
 */
@Injectable({ providedIn: 'root' })
export class DeepLinks {
  private readonly router = inject(Router);

  /** Capacitor holds a launch link until a listener exists, so cold starts are covered too. */
  listen(): void {
    if (!Capacitor.isNativePlatform()) return;
    void App.addListener('appUrlOpen', ({ url }) => this.open(url));
  }

  /** Navigates to the link's page. Returns false for links that aren't ours. */
  open(link: string): boolean {
    const path = parseDeepLink(link, appSettings.deepLinks);
    if (path === null) return false;
    void this.router.navigateByUrl(path);
    return true;
  }
}
