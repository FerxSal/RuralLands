import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AuthCallback } from './auth-callback';

describe('AuthCallback', () => {
  const navigateByUrl = vi.fn(() => Promise.resolve(true));
  const authenticated = signal(false);
  const auth = {
    isAuthenticated: authenticated,
    signInError: signal<string | null>(null),
    consumeReturnUrl: vi.fn(() => '/properties/3'),
    login: vi.fn(),
  };

  beforeEach(() => {
    navigateByUrl.mockClear();
    auth.login.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
  });

  it('forwards a signed-in user to where they were going', () => {
    authenticated.set(true);

    TestBed.createComponent(AuthCallback).detectChanges();

    expect(navigateByUrl).toHaveBeenCalledWith('/properties/3', { replaceUrl: true });
  });

  it('shows the failure and lets the user retry instead of looping', () => {
    authenticated.set(false);
    auth.signInError.set('Sign-in could not be completed.');
    const fixture = TestBed.createComponent(AuthCallback);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Sign-in failed');
    expect(el.textContent).toContain('Sign-in could not be completed.');

    el.querySelector('button')?.click();
    expect(auth.login).toHaveBeenCalledWith('/dashboard');
  });
});
