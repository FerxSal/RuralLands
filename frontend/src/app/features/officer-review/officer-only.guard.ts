import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

/** Sends anyone without the OFFICER role back to the dashboard. A convenience only: the API refuses everyone else with 403. */
export const officerOnly: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.roles().includes('OFFICER') ? true : inject(Router).createUrlTree(['/dashboard']);
};
