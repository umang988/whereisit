import type { Route } from '@angular/router';
import { areaRequiredGuard } from './area/area-guard';

/**
 * Every screen can be read without an account (AUTH-01). Sign-in is asked for
 * only at the first post, suggestion or vote, from S04.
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
    ],
  },
  { path: '**', redirectTo: 'home' },
];
