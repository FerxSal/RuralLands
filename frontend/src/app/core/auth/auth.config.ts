import { EnvironmentProviders, Provider, makeEnvironmentProviders, provideAppInitializer, inject } from '@angular/core';
import { AbstractSecurityStorage, provideAuth } from 'angular-auth-oidc-client';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { SplitTokenStorage } from './split-token-storage';

/**
 * OIDC wiring: Authorization Code flow with PKCE (the library always sends S256), refresh-token renewal, tokens in memory.
 * The Bearer header is added by the library's interceptor, only to URLs under `secureRoutes`.
 */
export function provideOidcAuth(): EnvironmentProviders {
  const { authority, clientId, scope } = environment.oidc;
  if (!authority || !clientId) {
    throw new Error('OIDC is not configured: set environment.oidc.authority and clientId.');
  }
  const origin = window.location.origin;
  const callbackPath = '/auth/callback';
  const storage: Provider = { provide: AbstractSecurityStorage, useClass: SplitTokenStorage };

  return makeEnvironmentProviders([
    provideAuth({
      config: {
        authority,
        clientId,
        scope,
        responseType: 'code',
        redirectUrl: `${origin}${callbackPath}`,
        // The library navigates after the code exchange. Keep it on our callback page, which forwards to the remembered
        // return URL, instead of its defaults ('/' would drop the deep link; '/unauthorized' does not exist and would loop).
        postLoginRoute: callbackPath,
        unauthorizedRoute: callbackPath,
        postLogoutRedirectUri: `${origin}/signed-out`,
        silentRenew: true,
        useRefreshToken: true,
        renewTimeBeforeTokenExpiresInSeconds: 60,
        autoUserInfo: false, // user details come from the ID token; no extra userinfo request
        // Trailing slash: '/api/...' gets the token, a look-alike such as '/apiary' does not (matches unauthorizedInterceptor).
        secureRoutes: [`${environment.apiBaseUrl}/`],
      },
    }),
    storage, // after provideAuth so it replaces the library's default web-storage implementation
    provideAppInitializer(() => inject(AuthService).initialize()),
  ]);
}
