import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  type ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  RouteReuseStrategy,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { IonicRouteStrategy } from '@ionic/angular/ionic-route-strategy';
import { provideIonicAngular } from '@ionic/angular/provide';
import { provideApiClient } from '@whereisit/api-client';
import { appSettings } from './app-settings';
import { appRoutes } from './app.routes';
import { authInterceptor } from './auth/auth-interceptor';
import { Session } from './auth/session';
import { DeepLinks } from './deep-links/deep-links';
import { registerIcons } from './icons';

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Page transitions follow the device's reduced-motion setting (WCAG 2.3.3).
    // Modal props reach components through setInput, so signal inputs work.
    provideIonicAngular({ animated: !prefersReducedMotion(), useSetInputAPI: true }),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Tabs load lazily, then the rest preload so switching tabs is instant.
    provideRouter(appRoutes, withComponentInputBinding(), withPreloading(PreloadAllModules)),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideApiClient({ baseUrl: appSettings.apiBaseUrl }),
    provideAppInitializer(() => {
      registerIcons();
      inject(DeepLinks).listen();
      // In the background: the app opens at once, and screens follow the session's status.
      void inject(Session).restore();
    }),
  ],
};
