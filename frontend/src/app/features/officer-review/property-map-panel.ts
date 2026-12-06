import { DecimalPipe } from '@angular/common';
import { Component, input, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { PropertyMap } from './property-map';
import { StaticMap } from './static-map';

type Mode = 'snapshot' | 'live';

/**
 * The details page's map panel. Opens on a still snapshot (nothing to load but a few tiles); "Live map" swaps in the
 * interactive Leaflet map, which is only created when asked for.
 */
@Component({
  selector: 'app-property-map-panel',
  imports: [DecimalPipe, PropertyMap, StaticMap],
  template: `
    <div class="head">
      <h2 id="map-heading">Map</h2>
      <div class="toggle" role="group" aria-label="Map view">
        <button type="button" [attr.aria-pressed]="mode() === 'snapshot'" (click)="mode.set('snapshot')">Snapshot</button>
        <button type="button" [attr.aria-pressed]="mode() === 'live'" (click)="mode.set('live')">Live map</button>
      </div>
    </div>

    @if (mode() === 'snapshot') {
      <app-static-map [latitude]="latitude()" [longitude]="longitude()" [label]="label()" />
    } @else {
      <app-property-map [latitude]="latitude()" [longitude]="longitude()" [label]="label()" />
    }

    <p class="foot">
      <span>{{ latitude() | number: '1.5-6' }}, {{ longitude() | number: '1.5-6' }}</span>
      <span class="attribution" [innerHTML]="attribution"></span>
    </p>
  `,
  styles: `
    :host { display: block; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3); flex-wrap: wrap; }
    h2 { margin: 0; font-size: 1rem; }
    .toggle { display: inline-flex; border: 1px solid var(--color-border); border-radius: var(--radius); overflow: hidden; }
    .toggle button { padding: var(--space-2) var(--space-3); font: inherit; font-size: 0.875rem; background: var(--color-surface); border: 0; cursor: pointer; }
    .toggle button + button { border-left: 1px solid var(--color-border); }
    .toggle button[aria-pressed='true'] { background: #14532d; color: #fff; }
    .foot { display: flex; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-2) 0 0; font-size: 0.8125rem; color: var(--color-text-muted); }
  `,
})
export class PropertyMapPanel {
  readonly latitude = input.required<number>();
  readonly longitude = input.required<number>();
  readonly label = input('the property location');

  protected readonly mode = signal<Mode>('snapshot');
  /** Configured in the environment file (trusted markup; Angular still sanitises it). */
  protected readonly attribution = environment.map.attribution;
}
