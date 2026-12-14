import type { Route } from '@angular/router';
import { areaRequiredGuard } from './area/area-guard';
import { signedInGuard } from './auth/signed-in-guard';

/**
 * Every screen can be read without an account (AUTH-01). Sign-in is asked for
 * only when an action needs it, through `AuthGate`.
 */
export const appRoutes: Route[] = [
  {
    path: 'welcome',
    loadComponent: () => import('./area/area-picker-page').then((m) => m.AreaPickerPage),
    data: { mode: 'first-run' },
  },
  {
    path: 'area',
    loadComponent: () => import('./area/area-picker-page').then((m) => m.AreaPickerPage),
    data: { mode: 'change' },
  },
  {
    path: 'terms',
    loadComponent: () => import('./legal/legal-page').then((m) => m.LegalPage),
    data: { doc: 'terms' },
  },
  {
    path: 'guidelines',
    loadComponent: () => import('./legal/legal-page').then((m) => m.LegalPage),
    data: { doc: 'guidelines' },
  },
  {
    // Over the request, like it outside the tabs. Anyone can fill it in; Post asks for sign-in.
    path: 'requests/:id/suggest',
    loadComponent: () => import('./suggestions/suggest-page').then((m) => m.SuggestPage),
  },
  {
    // Outside the tabs and the area guard: links to a request open from anywhere.
    path: 'requests/:id',
    loadComponent: () =>
      import('./requests/request-detail-page').then((m) => m.RequestDetailPage),
  },
  {
    // Outside the tabs, like a request. The map starts in the area being browsed.
    path: 'places/new',
    canActivate: [areaRequiredGuard],
    loadComponent: () => import('./places/add-place-page').then((m) => m.AddPlacePage),
  },
  {
    // Links to a place open from anywhere, without an account.
    path: 'places/:id',
    loadComponent: () => import('./places/place-detail-page').then((m) => m.PlaceDetailPage),
  },
  {
    path: '',
    canActivate: [areaRequiredGuard],
    loadComponent: () => import('./tabs/tabs-page').then((m) => m.TabsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'home', loadComponent: () => import('./home/home-page').then((m) => m.HomePage) },
      {
        path: 'explore',
        loadComponent: () => import('./explore/explore-page').then((m) => m.ExplorePage),
      },
      { path: 'ask', loadComponent: () => import('./ask/ask-page').then((m) => m.AskPage) },
      {
        path: 'activity',
        loadComponent: () => import('./activity/activity-page').then((m) => m.ActivityPage),
      },
      {
        path: 'profile',
        loadComponent: () => import('./profile/profile-page').then((m) => m.ProfilePage),
      },
      {
        path: 'profile/edit',
        canActivate: [signedInGuard],
        loadComponent: () =>
          import('./profile/edit-profile-page').then((m) => m.EditProfilePage),
      },
    ],
  },
  { path: '**', redirectTo: 'home' },
];
