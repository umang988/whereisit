import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AreaStore } from './area-store';

/**
 * Screens that show local content need an area. Without one, the person picks
 * it first and then continues to the page they were opening (a deep link, say).
 */
export const areaRequiredGuard: CanActivateFn = async (_route, state) => {
  const store = inject(AreaStore);
  const router = inject(Router);
  await store.ready();
  if (store.hasArea()) return true;
  return router.createUrlTree(['/welcome'], { queryParams: { next: state.url } });
};

const PICKER_PATHS = ['/welcome', '/area'];

/**
 * Where to go after picking an area. Only in-app paths are accepted, so a crafted
 * link can't send people elsewhere, and never the picker itself.
 */
export function safeNextUrl(next: string | null | undefined, fallback = '/home'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  const path = next.split(/[?#]/)[0];
  return PICKER_PATHS.includes(path) ? fallback : next;
}
