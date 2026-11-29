import { Component, inject, input, output } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header {
  protected readonly auth = inject(AuthService);
  readonly menuOpen = input(false);
  readonly menuToggle = output<void>();

  protected signOut(): void {
    void this.auth.logout();
  }
}
