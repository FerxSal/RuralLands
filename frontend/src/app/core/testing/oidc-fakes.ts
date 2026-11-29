import { Observable, Subject, of } from 'rxjs';
import { OidcClientNotification } from 'angular-auth-oidc-client';

export interface LoginResult {
  isAuthenticated: boolean;
  userData: unknown;
  accessToken: string;
  idToken: string;
  errorMessage?: string;
}

/** Minimal stand-in for OidcSecurityService so auth logic is tested without a browser redirect or an identity provider. */
export function createOidcFake() {
  const events$ = new Subject<OidcClientNotification<unknown>>();
  const fake = {
    checkAuth: vi.fn<() => Observable<LoginResult>>(() =>
      of({ isAuthenticated: false, userData: null, accessToken: '', idToken: '' }),
    ),
    isAuthenticated: vi.fn<() => Observable<boolean>>(() => of(false)),
    getUserData: vi.fn<() => Observable<unknown>>(() => of(null)),
    getPayloadFromAccessToken: vi.fn<() => Observable<unknown>>(() => of({})),
    authorize: vi.fn(),
    logoffAndRevokeTokens: vi.fn<() => Observable<unknown>>(() => of(null)),
    logoff: vi.fn<() => Observable<unknown>>(() => of(null)),
    logoffLocal: vi.fn(),
    forceRefreshSession: vi.fn<() => Observable<Partial<LoginResult>>>(() => of({ isAuthenticated: true })),
  };
  return { fake, events$, eventsService: { registerForEvents: () => events$.asObservable() } };
}

/** An access-token payload as the backend expects it (roles in `cognito:groups`). */
export function signedInAs(fake: ReturnType<typeof createOidcFake>['fake'], groups: string[], name = 'Dev User') {
  fake.isAuthenticated.mockReturnValue(of(true));
  fake.getUserData.mockReturnValue(of({ name, preferred_username: 'dev' }));
  fake.getPayloadFromAccessToken.mockReturnValue(of({ 'cognito:groups': groups }));
}
