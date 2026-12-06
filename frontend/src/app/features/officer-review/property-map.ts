import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, untracked, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { environment } from '../../../environments/environment';

/** Read-only map with one marker. The tile provider comes from the environment; the marker is drawn, not an image. */
@Component({
  selector: 'app-property-map',
  template: `<div #host class="map" role="img" [attr.aria-label]="'Map showing ' + label()"></div>`,
  styles: `
    :host { display: block; }
    .map { height: 18rem; border-radius: var(--radius); border: 1px solid var(--color-border); z-index: 0; }
  `,
})
export class PropertyMap {
  readonly latitude = input.required<number>();
  readonly longitude = input.required<number>();
  readonly label = input('the property location');

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private map?: L.Map;
  private marker?: L.CircleMarker;

  constructor() {
    afterNextRender(() => {
      this.map = L.map(this.host().nativeElement, { scrollWheelZoom: false });
      L.tileLayer(environment.map.tileUrl, { attribution: environment.map.attribution, maxZoom: 19 }).addTo(this.map);
      this.show(this.latitude(), this.longitude());
    });
    effect(() => {
      const [lat, lng] = [this.latitude(), this.longitude()];
      untracked(() => this.show(lat, lng));
    });
    inject(DestroyRef).onDestroy(() => this.map?.remove());
  }

  private show(lat: number, lng: number): void {
    if (!this.map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    this.map.setView([lat, lng], 14);
    this.marker?.remove();
    this.marker = L.circleMarker([lat, lng], { radius: 9, color: '#14532d', fillColor: '#2f9e5b', fillOpacity: 0.8 }).addTo(this.map);
  }
}
