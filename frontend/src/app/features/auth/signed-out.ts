import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

/** Public landing page after logout, so signing out does not bounce straight back into the login form. */
@Component({
  selector: 'app-signed-out',
  template: `
    <main class="status">
      <h1>You have signed out</h1>
      <p class="muted">Your session has ended.</p>
      <button type="button" class="button" (click)="auth.login('/dashboard')">Sign in again</button>
    </main>
  `,
  styleUrl: './auth-pages.scss',
})
export class SignedOut {
  protected readonly auth = inject(AuthService);
}
