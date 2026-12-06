import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { landownerOnly } from './features/registration/landowner-only.guard';
import { unsavedChangesGuard } from './features/registration/unsaved-changes.guard';
import { officerOnly } from './features/officer-review/officer-only.guard';
import { Shell } from './layout/shell/shell';

export const routes: Routes = [
  // Public: the identity provider redirects here after sign-in, and after sign-out.
  {
    path: 'auth/callback',
    title: 'Signing in',
    loadComponent: () => import('./features/auth/auth-callback').then((m) => m.AuthCallback),
  },
  {
    path: 'signed-out',
    title: 'Signed out',
    loadComponent: () => import('./features/auth/signed-out').then((m) => m.SignedOut),
  },
  // Everything else requires a signed-in user (UI guard; the API enforces access itself).
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        // Officers only (UI convenience: the API enforces it). The queue of properties awaiting an officer's review.
        path: 'registry-office',
        title: 'Registry office',
        canActivate: [officerOnly],
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        // Landowners only (UI convenience: the API enforces it). Leaving with unsaved input asks first.
        path: 'properties/new',
        title: 'Register property',
        canActivate: [landownerOnly],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/registration/property-registration').then((m) => m.PropertyRegistration),
      },
      {
        // After 'properties/new' so that "new" is never read as an id. The page itself validates the id.
        path: 'properties/:id',
        title: 'Property details',
        loadComponent: () =>
          import('./features/property-details/property-details').then((m) => m.PropertyDetails),
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
