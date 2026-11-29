import { Component, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

interface NavItem {
  label: string;
  path: string;
}

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  readonly navigated = output<void>();

  // Landowner navigation. Officer navigation and role filtering come with authentication;
  // routes are added here as each feature is built.
  protected readonly items: NavItem[] = [{ label: 'Dashboard', path: '/dashboard' }];
}
