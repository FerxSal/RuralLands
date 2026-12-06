import { Component, computed, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AppRole, AuthService } from '../../core/auth/auth.service';

interface NavItem {
  label: string;
  path: string;
  /** Shown only to users holding this role. A display convenience: the API enforces access itself. */
  role?: AppRole;
}

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  private readonly auth = inject(AuthService);

  readonly navigated = output<void>();

  // Routes are added here as each feature is built.
  private readonly items: NavItem[] = [
    { label: 'Dashboard', path: '/dashboard' },
    { label: 'Register property', path: '/properties/new', role: 'LANDOWNER' },
    { label: 'Registry office', path: '/registry-office', role: 'OFFICER' },
  ];

  protected readonly visibleItems = computed(() =>
    this.items.filter((item) => !item.role || this.auth.roles().includes(item.role)),
  );
}
