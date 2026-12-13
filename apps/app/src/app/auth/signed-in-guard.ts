import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { Session } from './session';

/**
 * Pages that only make sense signed in, such as Edit profile. Opened signed
 * out (an old link, a session that ended), they go to Profile, which offers sign-in.
 */
export const signedInGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  await session.restore();
  return session.signedIn() || router.createUrlTree(['/profile']);
};
