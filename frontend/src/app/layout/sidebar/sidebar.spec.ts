import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AppRole, AuthService } from '../../core/auth/auth.service';
import { Sidebar } from './sidebar';

describe('Sidebar', () => {
  const roles = signal<AppRole[]>([]);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { roles } }],
    });
  });

  const links = () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a')).map((a) => ({
      label: a.textContent?.trim(),
      href: a.getAttribute('href'),
    }));
  };

  const dashboard = { label: 'Dashboard', href: '/dashboard' };
  const register = { label: 'Register property', href: '/properties/new' };

  it.each([
    [['LANDOWNER'] as AppRole[], [dashboard, register]],
    [['LANDOWNER', 'OFFICER'] as AppRole[], [dashboard, register]],
    [['OFFICER'] as AppRole[], [dashboard]],
    [[] as AppRole[], [dashboard]],
  ])('roles %j see %j', (userRoles, expected) => {
    roles.set(userRoles);

    expect(links()).toEqual(expected);
  });

  it('follows role changes (for example after a token renewal)', () => {
    roles.set(['OFFICER']);
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
    const count = () => (fixture.nativeElement as HTMLElement).querySelectorAll('nav a').length;
    expect(count()).toBe(1);

    roles.set(['LANDOWNER']);
    fixture.detectChanges();

    expect(count()).toBe(2);
  });
});
