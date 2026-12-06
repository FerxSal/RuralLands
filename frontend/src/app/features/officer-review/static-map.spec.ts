import { TestBed } from '@angular/core/testing';
import { PropertyMapPanel } from './property-map-panel';
import { StaticMap, tileCoordinates } from './static-map';

describe('tileCoordinates', () => {
  it('puts the equator/prime meridian at the middle of the world', () => {
    const { x, y } = tileCoordinates(0, 0, 1);
    expect(x).toBeCloseTo(1, 6);
    expect(y).toBeCloseTo(1, 6);
  });

  it('matches a known tile (Lisbon at zoom 10 is tile 486/392)', () => {
    const { x, y } = tileCoordinates(38.7223, -9.1393, 10);
    expect([Math.floor(x), Math.floor(y)]).toEqual([486, 392]);
  });

  it('clamps latitudes beyond the Mercator limit', () => {
    expect(Number.isFinite(tileCoordinates(90, 0, 3).y)).toBe(true);
  });
});

describe('StaticMap', () => {
  function render(lat: number, lng: number, zoom = 15) {
    const fixture = TestBed.createComponent(StaticMap);
    fixture.componentRef.setInput('latitude', lat);
    fixture.componentRef.setInput('longitude', lng);
    fixture.componentRef.setInput('zoom', zoom);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('draws a 3x3 block of tiles around the point', () => {
    const el = render(38.7223, -9.1393);
    const srcs = Array.from(el.querySelectorAll('img')).map((i) => i.getAttribute('src'));

    expect(srcs).toHaveLength(9);
    expect(new Set(srcs).size).toBe(9);
    expect(srcs.every((s) => s?.startsWith('https://tile.openstreetmap.org/15/'))).toBe(true);
    expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('Map snapshot');
  });

  it('wraps across the antimeridian and skips tiles beyond the poles', () => {
    const wrapped = render(0, 179.9999, 2).querySelectorAll('img');
    const xs = Array.from(wrapped).map((i) => Number(i.getAttribute('src')?.split('/').at(-2)));
    expect(xs.every((x) => x >= 0 && x < 4)).toBe(true);

    expect(render(85, 0, 2).querySelectorAll('img').length).toBeLessThan(9);
  });
});

describe('PropertyMapPanel', () => {
  it('opens on the snapshot and only creates the live map when asked', async () => {
    const fixture = TestBed.createComponent(PropertyMapPanel);
    fixture.componentRef.setInput('latitude', 38.7);
    fixture.componentRef.setInput('longitude', -9.1);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggle = (label: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;

    expect(el.querySelector('app-static-map')).not.toBeNull();
    expect(el.querySelector('app-property-map')).toBeNull();
    expect(toggle('Snapshot').getAttribute('aria-pressed')).toBe('true');

    toggle('Live map').click();
    fixture.detectChanges();
    expect(el.querySelector('app-property-map')).not.toBeNull();
    expect(el.querySelector('app-static-map')).toBeNull();
    expect(toggle('Live map').getAttribute('aria-pressed')).toBe('true');

    toggle('Snapshot').click();
    fixture.detectChanges();
    expect(el.querySelector('app-static-map')).not.toBeNull();
  });
});
