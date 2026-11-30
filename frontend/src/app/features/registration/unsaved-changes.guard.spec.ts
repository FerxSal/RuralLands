import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const run = (canLeave: () => boolean) =>
    unsavedChangesGuard({ canLeave }, {} as ActivatedRouteSnapshot, {} as RouterStateSnapshot, {} as RouterStateSnapshot);

  it('asks the page whether it can be left, and follows its answer', () => {
    expect(run(() => true)).toBe(true);
    expect(run(() => false)).toBe(false);
  });
});
