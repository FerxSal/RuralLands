import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusBadge } from '../../shared/components/status-badge/status-badge';
import { Property } from './property.model';

/** Presentational card for one property: only fields the API returns, and nothing is shown for a missing value. */
@Component({
  selector: 'app-property-card',
  imports: [DatePipe, DecimalPipe, RouterLink, StatusBadge],
  templateUrl: './property-card.html',
  styleUrl: './property-card.scss',
})
export class PropertyCard {
  readonly property = input.required<Property>();

  protected readonly hasLocation = computed(
    () => Number.isFinite(this.property().latitude) && Number.isFinite(this.property().longitude),
  );
  protected readonly description = computed(() => this.property().description?.trim() || null);
}
