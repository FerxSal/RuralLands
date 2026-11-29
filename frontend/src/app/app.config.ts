import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from 'angular-auth-oidc-client';
import { provideOidcAuth } from './core/auth/auth.config';
import { apiErrorInterceptor } from './core/interceptors/api-error.interceptor';
import { unauthorizedInterceptor } from './core/interceptors/unauthorized.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Outermost first: errors are mapped last; a 401 is refreshed and replayed inside, so the replay passes the Bearer interceptor again.
    provideHttpClient(withInterceptors([apiErrorInterceptor, unauthorizedInterceptor, authInterceptor()])),
    provideOidcAuth(),
  ],
};
