import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

/**
 * Sends anyone without the LANDOWNER role back to the dashboard instead of showing a form they cannot use.
 * A convenience only: the API refuses everyone else with 403 regardless of what the UI shows.
 */
export const landownerOnly: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.roles().includes('LANDOWNER') ? true : inject(Router).createUrlTree(['/dashboard']);
};
