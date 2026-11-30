import { CanDeactivateFn } from '@angular/router';

/** A page that knows whether leaving it would lose work (and may ask the user). */
export interface HasUnsavedChanges {
  canLeave(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => component.canLeave();
