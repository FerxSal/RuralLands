import { Component, computed, input } from '@angular/core';
import { environment } from '../../../environments/environment';

const TILE = 256;
const MAX_LAT = 85.0511; // Web Mercator limit

/** Tile column/row (fractional) of a point at a zoom level, in the standard "slippy map" scheme used by every tile server. */
export function tileCoordinates(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  };
}

interface Tile {
  url: string;
  left: number;
  top: number;
}

/**
 * A still picture of the map around a point: a 3x3 block of tiles with the property marked in the middle. No JavaScript map
 * library and no interaction, so it is cheap to show and easy to read at a glance. Uses the same tile provider as the live map.
 */
@Component({
  selector: 'app-static-map',
  template: `
    <div class="viewport" role="img" [attr.aria-label]="'Map snapshot of ' + label()">
      <div class="canvas" [style.left]="canvasLeft()" [style.top]="canvasTop()">
        @for (t of tiles(); track t.url) {
          <img class="map-tile" [src]="t.url" alt="" width="256" height="256" [style.left.px]="t.left" [style.top.px]="t.top" />
        }
      </div>
      <span class="marker" aria-hidden="true"></span>
    </div>
  `,
  styles: `
    :host { display: block; }
    .viewport { position: relative; overflow: hidden; height: 18rem; border-radius: var(--radius); border: 1px solid var(--color-border); background: #e8eeea; }
    .canvas { position: absolute; width: 768px; height: 768px; }
    .map-tile { position: absolute; display: block; }
    .marker { position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: #2f9e5b; border: 3px solid #14532d; box-shadow: 0 0 0 3px rgb(255 255 255 / 70%); }
  `,
})
export class StaticMap {
  readonly latitude = input.required<number>();
  readonly longitude = input.required<number>();
  readonly label = input('the property location');
  readonly zoom = input(15);

  private readonly point = computed(() => tileCoordinates(this.latitude(), this.longitude(), this.zoom()));

  // The centre tile sits in the middle of the 3x3 block; shift the block so the point itself is at the viewport centre.
  protected readonly canvasLeft = computed(() => `calc(50% - ${TILE + (this.point().x % 1) * TILE}px)`);
  protected readonly canvasTop = computed(() => `calc(50% - ${TILE + (this.point().y % 1) * TILE}px)`);

  protected readonly tiles = computed<Tile[]>(() => {
    const z = this.zoom();
    const n = 2 ** z;
    const { x, y } = this.point();
    const [cx, cy] = [Math.floor(x), Math.floor(y)];
    const result: Tile[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ty = cy + dy;
        if (ty < 0 || ty >= n) continue; // beyond the poles
        const tx = (((cx + dx) % n) + n) % n; // wraps around the antimeridian
        const url = environment.map.tileUrl.replace('{z}', String(z)).replace('{x}', String(tx)).replace('{y}', String(ty));
        result.push({ url, left: (dx + 1) * TILE, top: (dy + 1) * TILE });
      }
    }
    return result;
  });
}
