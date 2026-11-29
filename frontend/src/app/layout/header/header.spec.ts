import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService, Session } from '../../core/auth/auth.service';
import { Header } from './header';

describe('Header', () => {
  const session = signal<Session | null>(null);
  const logout = vi.fn(() => Promise.resolve());

  beforeEach(() => {
    logout.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { session, logout } }] });
  });

  it('shows the user, their roles and a working sign-out when signed in', () => {
    session.set({ name: 'Olga Officer', roles: ['OFFICER'] });
    const fixture = TestBed.createComponent(Header);
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Olga Officer');
    expect(el.textContent).toContain('OFFICER');
    el.querySelector<HTMLButtonElement>('.header__signout')?.click();
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('shows no user controls when signed out', () => {
    session.set(null);
    const fixture = TestBed.createComponent(Header);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.header__signout')).toBeNull();
  });
});
