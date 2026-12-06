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
  const office = { label: 'Registry office', href: '/registry-office' };

  it.each([
    [['LANDOWNER'] as AppRole[], [dashboard, register]],
    [['LANDOWNER', 'OFFICER'] as AppRole[], [dashboard, register, office]],
    [['OFFICER'] as AppRole[], [dashboard, office]],
    [[] as AppRole[], [dashboard]],
  ])('roles %j see %j', (userRoles, expected) => {
    roles.set(userRoles);

    expect(links()).toEqual(expected);
  });

  it('follows role changes (for example after a token renewal)', () => {
    roles.set(['OFFICER']);
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
    const labels = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a')).map((a) => a.textContent?.trim());
    expect(labels()).toEqual(['Dashboard', 'Registry office']);

    roles.set(['LANDOWNER']);
    fixture.detectChanges();

    expect(labels()).toEqual(['Dashboard', 'Register property']);
  });
});
