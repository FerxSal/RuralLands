import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { EventTypes, OidcSecurityService, PublicEventsService } from 'angular-auth-oidc-client';
import {
  Observable,
  catchError,
  filter,
  finalize,
  firstValueFrom,
  forkJoin,
  map,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';
import { environment } from '../../../environments/environment';

export type AppRole = 'LANDOWNER' | 'OFFICER';

export interface Session {
  name: string;
  roles: AppRole[];
}

const KNOWN_ROLES: readonly AppRole[] = ['LANDOWNER', 'OFFICER'];
const RETURN_URL_KEY = 'rurallands.auth.returnUrl';
const DEFAULT_RETURN_URL = '/dashboard';
const SESSION_LOSS_DEBOUNCE_MS = 10_000;

/**
 * Sign-in state for the UI. Authorization is the backend's job (it validates the JWT and the role on every request);
 * the roles exposed here only drive what the interface shows.
 *
 * Why a service around the library: components and guards depend on this small, typed surface, not on the library,
 * so the library can change without touching them.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly oidc = inject(OidcSecurityService);
  private readonly router = inject(Router);

  private readonly sessionState = signal<Session | null>(null);
  private readonly errorState = signal<string | null>(null);
  private refreshInFlight$: Observable<boolean> | null = null;
  private lastSessionLossAt = 0;
  private signingOut = false;

  readonly session = this.sessionState.asReadonly();
  readonly isAuthenticated = computed(() => this.sessionState() !== null);
  readonly roles = computed(() => this.sessionState()?.roles ?? []);
  readonly signInError = this.errorState.asReadonly();

  constructor() {
    // Keep the UI in step with the library's token lifecycle (silent renewals and failures).
    const events = inject(PublicEventsService);
    events
      .registerForEvents()
      .pipe(
        filter(
          (e) =>
            !this.signingOut &&
            [EventTypes.NewAuthenticationResult, EventTypes.UserDataChanged].includes(e.type),
        ),
        switchMap(() => this.loadSession()),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((session) => {
        if (session) {
          this.sessionState.set(session);
        }
      });
    events
      .registerForEvents()
      .pipe(
        filter((e) => e.type === EventTypes.SilentRenewFailed),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.handleSessionLost());
  }

  /** Runs before the app starts: completes a login redirect (code exchange) if the URL carries one, else restores nothing. */
  async initialize(): Promise<void> {
    try {
      const result = await firstValueFrom(this.oidc.checkAuth());
      if (result.isAuthenticated) {
        this.lastSessionLossAt = 0;
        this.sessionState.set(await firstValueFrom(this.loadSession()));
      } else if (result.errorMessage) {
        this.errorState.set('Sign-in could not be completed.');
      }
    } catch {
      this.errorState.set('Sign-in could not be completed.');
    }
  }

  hasRole(role: AppRole): boolean {
    return this.roles().includes(role);
  }

  /** Redirects to the identity provider (Authorization Code + PKCE). `returnUrl` is where to come back to afterwards. */
  login(returnUrl: string = this.router.url): void {
    this.errorState.set(null);
    sessionStorage.setItem(RETURN_URL_KEY, sanitizeReturnUrl(returnUrl));
    this.oidc.authorize();
  }

  /** Where to go after a completed login; one-shot. Only same-app paths are ever returned. */
  consumeReturnUrl(): string {
    const stored = sessionStorage.getItem(RETURN_URL_KEY);
    sessionStorage.removeItem(RETURN_URL_KEY);
    return sanitizeReturnUrl(stored);
  }

  /** Revokes the refresh token, clears memory and ends the identity-provider session (redirects the browser). */
  async logout(): Promise<void> {
    this.signingOut = true; // a late library event must not repopulate the header while we sign out
    this.sessionState.set(null);
    try {
      await firstValueFrom(this.oidc.logoffAndRevokeTokens());
    } catch {
      // Revocation failed (e.g. IdP unreachable): still end the local and IdP session.
      try {
        await firstValueFrom(this.oidc.logoff());
      } catch {
        // No way to reach the IdP at all: end the session locally and leave the protected pages ourselves.
        this.oidc.logoffLocal();
        void this.router.navigateByUrl('/signed-out');
      }
    }
  }

  /**
   * Gets new tokens with the refresh token. One refresh at a time: concurrent callers share the same request, because
   * refresh tokens may be single-use. Never errors; emits whether the session is still valid.
   */
  refreshSession(): Observable<boolean> {
    if (!this.refreshInFlight$) {
      this.refreshInFlight$ = this.oidc.forceRefreshSession().pipe(
        map((result) => result.isAuthenticated),
        catchError(() => of(false)),
        switchMap((ok) =>
          ok ? this.loadSession().pipe(map((s) => this.adopt(s))) : of(false),
        ),
        finalize(() => (this.refreshInFlight$ = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.refreshInFlight$;
  }

  /**
   * The session cannot be recovered (refresh failed, 401 after refresh): drop local state and sign in again.
   * Calls within a few seconds are one incident (several requests fail together). It is time-boxed rather than a
   * permanent latch, so if the redirect never leaves the page (IdP unreachable) a later failure can try again.
   */
  handleSessionLost(): void {
    const now = Date.now();
    if (now - this.lastSessionLossAt < SESSION_LOSS_DEBOUNCE_MS) {
      return;
    }
    this.lastSessionLossAt = now;
    this.oidc.logoffLocal();
    this.sessionState.set(null);
    this.login(this.router.url);
  }

  private adopt(session: Session | null): boolean {
    if (session) {
      this.sessionState.set(session);
    }
    return session !== null;
  }

  private loadSession(): Observable<Session | null> {
    return this.oidc.isAuthenticated().pipe(
      switchMap((authenticated) =>
        authenticated
          ? forkJoin({
              user: this.oidc.getUserData(),
              accessToken: this.oidc.getPayloadFromAccessToken(),
            }).pipe(map(({ user, accessToken }) => toSession(user, accessToken)))
          : of(null),
      ),
      catchError(() => of(null)),
    );
  }
}

function toSession(user: unknown, accessToken: unknown): Session {
  const profile = asRecord(user);
  const claims = asRecord(accessToken);
  const name = [profile['name'], profile['preferred_username'], profile['email']].find(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );
  const groups = claims[environment.oidc.rolesClaim];
  const roles = Array.isArray(groups)
    ? KNOWN_ROLES.filter((role) => groups.includes(role))
    : [];
  return { name: name ?? 'Signed-in user', roles };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** Only an in-app absolute path is accepted, so a crafted link cannot turn the login redirect into an open redirect. */
export function sanitizeReturnUrl(url: string | null | undefined): string {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.includes('\\') || /[\r\n]/.test(url)) {
    return DEFAULT_RETURN_URL;
  }
  if (url.startsWith('/auth/callback') || url.startsWith('/signed-out')) {
    return DEFAULT_RETURN_URL;
  }
  return url;
}
