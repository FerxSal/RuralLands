import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { OidcSecurityService, PublicEventsService, EventTypes } from 'angular-auth-oidc-client';
import { firstValueFrom, of, throwError, Subject } from 'rxjs';
import { createOidcFake, signedInAs } from '../testing/oidc-fakes';
import { AuthService, sanitizeReturnUrl } from './auth.service';

describe('AuthService', () => {
  let oidc: ReturnType<typeof createOidcFake>;
  let service: AuthService;
  let router: { url: string; navigateByUrl: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    sessionStorage.clear();
    oidc = createOidcFake();
    router = { url: '/dashboard', navigateByUrl: vi.fn(() => Promise.resolve(true)) };
    TestBed.configureTestingModule({
      providers: [
        { provide: OidcSecurityService, useValue: oidc.fake },
        { provide: PublicEventsService, useValue: oidc.eventsService },
        { provide: Router, useValue: router },
      ],
    });
    service = TestBed.inject(AuthService);
  });

  describe('initialize', () => {
    it('stays signed out when there is no session', async () => {
      await service.initialize();

      expect(service.isAuthenticated()).toBe(false);
      expect(service.session()).toBeNull();
    });

    it('builds the session from the ID token profile and the access-token groups', async () => {
      signedInAs(oidc.fake, ['OFFICER'], 'Olga Officer');
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));

      await service.initialize();

      expect(service.isAuthenticated()).toBe(true);
      expect(service.session()).toEqual({ name: 'Olga Officer', roles: ['OFFICER'] });
      expect(service.hasRole('OFFICER')).toBe(true);
      expect(service.hasRole('LANDOWNER')).toBe(false);
    });

    it('only exposes known roles, ignoring other groups', async () => {
      signedInAs(oidc.fake, ['LANDOWNER', 'admins', 'officer', 'ROLE_ADMIN']);
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));

      await service.initialize();

      expect(service.roles()).toEqual(['LANDOWNER']);
    });

    it('treats a token without the groups claim as having no roles', async () => {
      signedInAs(oidc.fake, []);
      oidc.fake.getPayloadFromAccessToken.mockReturnValue(of({}));
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));

      await service.initialize();

      expect(service.isAuthenticated()).toBe(true);
      expect(service.roles()).toEqual([]);
    });

    it('reports a failed code exchange without throwing', async () => {
      oidc.fake.checkAuth.mockReturnValue(
        of({ isAuthenticated: false, userData: null, accessToken: '', idToken: '', errorMessage: 'state mismatch' }),
      );

      await service.initialize();

      expect(service.isAuthenticated()).toBe(false);
      expect(service.signInError()).toBe('Sign-in could not be completed.');
    });

    it('survives the library throwing', async () => {
      oidc.fake.checkAuth.mockReturnValue(throwError(() => new Error('network')));

      await expect(service.initialize()).resolves.toBeUndefined();
      expect(service.signInError()).not.toBeNull();
    });
  });

  describe('login', () => {
    it('starts the redirect and remembers where to return to', () => {
      service.login('/properties?page=2');

      expect(oidc.fake.authorize).toHaveBeenCalledTimes(1);
      expect(service.consumeReturnUrl()).toBe('/properties?page=2');
      expect(service.consumeReturnUrl()).toBe('/dashboard'); // one-shot
    });

    it('defaults to the current route', () => {
      router.url = '/properties/42';
      service.login();
      expect(service.consumeReturnUrl()).toBe('/properties/42');
    });
  });

  describe('sanitizeReturnUrl', () => {
    it.each([
      ['https://evil.example/x'],
      ['//evil.example'],
      ['/\\evil.example'],
      ['javascript:alert(1)'],
      ['properties'],
      ['/ok\r\nSet-Cookie: x=1'],
      [''],
      [null],
      [undefined],
      ['/auth/callback?code=abc'],
      ['/signed-out'],
    ])('falls back to the dashboard for %s', (url) => {
      expect(sanitizeReturnUrl(url)).toBe('/dashboard');
    });

    it('keeps in-app paths, queries and fragments', () => {
      expect(sanitizeReturnUrl('/properties/1?tab=map#top')).toBe('/properties/1?tab=map#top');
    });
  });

  describe('logout', () => {
    it('revokes tokens, clears the session and ends the IdP session', async () => {
      signedInAs(oidc.fake, ['LANDOWNER']);
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));
      await service.initialize();

      await service.logout();

      expect(oidc.fake.logoffAndRevokeTokens).toHaveBeenCalledTimes(1);
      expect(service.isAuthenticated()).toBe(false);
    });

    it('still ends the session when revocation fails', async () => {
      oidc.fake.logoffAndRevokeTokens.mockReturnValue(throwError(() => new Error('revocation unavailable')));

      await service.logout();

      expect(oidc.fake.logoff).toHaveBeenCalledTimes(1);
      expect(service.isAuthenticated()).toBe(false);
    });

    it('falls back to a local logoff if even the IdP logoff fails', async () => {
      oidc.fake.logoffAndRevokeTokens.mockReturnValue(throwError(() => new Error('x')));
      oidc.fake.logoff.mockReturnValue(throwError(() => new Error('y')));

      await service.logout();

      expect(oidc.fake.logoffLocal).toHaveBeenCalledTimes(1);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/signed-out'); // never left on a protected page
    });

    it('does not let a late library event bring the user back into the header while signing out', async () => {
      signedInAs(oidc.fake, ['OFFICER']);
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));
      await service.initialize();
      const pending = new Subject<unknown>();
      oidc.fake.logoffAndRevokeTokens.mockReturnValue(pending.asObservable());

      const done = service.logout();
      oidc.events$.next({ type: EventTypes.UserDataChanged }); // library still reports an authenticated user
      await Promise.resolve();
      pending.next(null);
      pending.complete();
      await done;

      expect(service.isAuthenticated()).toBe(false);
    });
  });

  describe('token refresh', () => {
    it('adopts the refreshed session', async () => {
      signedInAs(oidc.fake, ['OFFICER']);

      expect(await firstValueFrom(service.refreshSession())).toBe(true);
      expect(service.roles()).toEqual(['OFFICER']);
    });

    it('reports failure instead of throwing', async () => {
      oidc.fake.forceRefreshSession.mockReturnValue(throwError(() => new Error('invalid_grant')));
      expect(await firstValueFrom(service.refreshSession())).toBe(false);

      oidc.fake.forceRefreshSession.mockReturnValue(of({ isAuthenticated: false }));
      expect(await firstValueFrom(service.refreshSession())).toBe(false);
    });

    it('shares one refresh among concurrent callers (refresh tokens can be single-use)', async () => {
      signedInAs(oidc.fake, ['OFFICER']);
      const gate = new Subject<{ isAuthenticated: boolean }>();
      oidc.fake.forceRefreshSession.mockReturnValue(gate.asObservable());

      const results = Promise.all([
        firstValueFrom(service.refreshSession()),
        firstValueFrom(service.refreshSession()),
        firstValueFrom(service.refreshSession()),
      ]);
      gate.next({ isAuthenticated: true });
      gate.complete();

      expect(await results).toEqual([true, true, true]);
      expect(oidc.fake.forceRefreshSession).toHaveBeenCalledTimes(1);
    });

    it('allows a new refresh after the previous one finished', async () => {
      signedInAs(oidc.fake, ['OFFICER']);
      await firstValueFrom(service.refreshSession());
      await firstValueFrom(service.refreshSession());
      expect(oidc.fake.forceRefreshSession).toHaveBeenCalledTimes(2);
    });
  });

  describe('session lifecycle', () => {
    it('can sign in again for a later failure if the first redirect never left the page', () => {
      const now = vi.spyOn(Date, 'now');
      now.mockReturnValue(1_000_000);
      service.handleSessionLost();
      now.mockReturnValue(1_003_000); // same incident: ignored
      service.handleSessionLost();
      now.mockReturnValue(1_020_000); // much later: tries again
      service.handleSessionLost();
      now.mockRestore();

      expect(oidc.fake.authorize).toHaveBeenCalledTimes(2);
    });

    it('picks up renewed tokens announced by the library', async () => {
      signedInAs(oidc.fake, ['LANDOWNER']);
      oidc.events$.next({ type: EventTypes.NewAuthenticationResult });
      await vi.waitFor(() => expect(service.roles()).toEqual(['LANDOWNER']));

      signedInAs(oidc.fake, ['OFFICER']); // e.g. role granted before the next renewal
      oidc.events$.next({ type: EventTypes.NewAuthenticationResult });
      await vi.waitFor(() => expect(service.roles()).toEqual(['OFFICER']));
    });

    it('signs in again, once, when silent renewal fails', async () => {
      signedInAs(oidc.fake, ['LANDOWNER']);
      oidc.fake.checkAuth.mockReturnValue(of({ isAuthenticated: true, userData: {}, accessToken: 'a', idToken: 'i' }));
      await service.initialize();
      router.url = '/properties/7';

      oidc.events$.next({ type: EventTypes.SilentRenewFailed });
      oidc.events$.next({ type: EventTypes.SilentRenewFailed });

      expect(oidc.fake.logoffLocal).toHaveBeenCalledTimes(1);
      expect(service.isAuthenticated()).toBe(false);
      expect(oidc.fake.authorize).toHaveBeenCalledTimes(1);
      expect(service.consumeReturnUrl()).toBe('/properties/7');
    });
  });
});
