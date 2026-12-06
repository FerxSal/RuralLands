import { Component, computed, input } from '@angular/core';
import { PropertyStatus } from '../../../features/properties/property.model';

const LABELS: Record<PropertyStatus, string> = {
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CORRECTIONS_REQUESTED: 'Corrections requested',
};

/** Status shown as text plus colour, never colour alone. An unknown future status is shown as received, in neutral style. */
@Component({
  selector: 'app-status-badge',
  template: `<span class="badge" [class]="'badge badge--' + modifier()">{{ label() }}</span>`,
  styles: `
    .badge {
      display: inline-block;
      padding: 2px var(--space-3);
      border-radius: 999px;
      border: 1px solid transparent;
      font-size: 0.75rem;
      font-weight: 600;
      line-height: 1.5;
      white-space: nowrap;
    }
    .badge--submitted { background: #fff4d6; color: #6b4200; border-color: #f0d58a; }
    .badge--approved { background: #dcf3e4; color: #14532d; border-color: #a9dcb9; }
    .badge--rejected { background: #fde2e2; color: #8a1c1c; border-color: #f2b3b3; }
    .badge--corrections_requested { background: #e3eefb; color: #1b3f73; border-color: #aec8ea; }
    .badge--unknown { background: #eef1f0; color: var(--color-text); border-color: var(--color-border); }
  `,
})
export class StatusBadge {
  readonly status = input.required<PropertyStatus>();

  protected readonly label = computed(() => LABELS[this.status()] ?? String(this.status()));
  protected readonly modifier = computed(() => (this.status() in LABELS ? this.status().toLowerCase() : 'unknown'));
}
