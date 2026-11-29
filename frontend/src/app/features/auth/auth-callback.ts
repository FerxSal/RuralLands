import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

/**
 * Target of the identity provider's redirect. The code exchange already ran before the app started
 * (see provideOidcAuth), so this page only forwards the user, or reports that sign-in failed.
 */
@Component({
  selector: 'app-auth-callback',
  template: `
    @if (auth.isAuthenticated()) {
      <p class="status">Signing you in…</p>
    } @else {
      <main class="status" role="alert">
        <h1>Sign-in failed</h1>
        <p class="muted">{{ auth.signInError() ?? 'You are not signed in.' }}</p>
        <button type="button" class="button" (click)="auth.login('/dashboard')">Try again</button>
      </main>
    }
  `,
  styleUrl: './auth-pages.scss',
})
export class AuthCallback implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      void this.router.navigateByUrl(this.auth.consumeReturnUrl(), { replaceUrl: true });
    }
  }
}
