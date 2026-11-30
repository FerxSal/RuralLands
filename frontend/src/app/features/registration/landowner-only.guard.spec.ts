import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AppRole, AuthService } from '../../core/auth/auth.service';
import { landownerOnly } from './landowner-only.guard';

describe('landownerOnly', () => {
  const roles = signal<AppRole[]>([]);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { roles } }],
    });
  });

  const run = () =>
    TestBed.runInInjectionContext(() => landownerOnly({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));

  it.each([[['LANDOWNER']], [['LANDOWNER', 'OFFICER']], [['OFFICER', 'LANDOWNER']]] as AppRole[][][])(
    'lets %j in',
    (userRoles) => {
      roles.set(userRoles);

      expect(run()).toBe(true);
    },
  );

  it.each([[['OFFICER']], [[]]] as AppRole[][][])('sends %j to the dashboard instead', (userRoles) => {
    roles.set(userRoles);

    const result = run();

    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/dashboard');
  });
});
