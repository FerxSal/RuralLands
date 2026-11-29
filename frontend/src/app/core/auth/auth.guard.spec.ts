import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  const authenticated = signal(false);
  const login = vi.fn();

  beforeEach(() => {
    login.mockReset();
    authenticated.set(false);
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { isAuthenticated: authenticated, login } }],
    });
  });

  const run = (url: string) =>
    TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );

  it('lets a signed-in user through', () => {
    authenticated.set(true);

    expect(run('/dashboard')).toBe(true);
    expect(login).not.toHaveBeenCalled();
  });

  it('sends an anonymous user to sign in and brings them back to the requested page', () => {
    expect(run('/properties/9')).toBe(false);

    expect(login).toHaveBeenCalledWith('/properties/9');
  });
});
