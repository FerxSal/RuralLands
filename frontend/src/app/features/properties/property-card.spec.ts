import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PropertyCard } from './property-card';
import { Property } from './property.model';

const base: Property = {
  id: '7f1c0d9e-0000-4000-8000-000000000001',
  title: 'Quinta do Sol',
  areaHectares: 12.5,
  latitude: 38.7,
  longitude: -9.1,
  cropType: 'Olive',
  description: 'Terraced grove near the river.',
  status: 'APPROVED',
  createdAt: '2026-11-29T10:15:30Z',
};

function render(overrides: Partial<Property> = {}): HTMLElement {
  const fixture = TestBed.createComponent(PropertyCard);
  fixture.componentRef.setInput('property', { ...base, ...overrides });
  fixture.detectChanges();
  return fixture.nativeElement;
}

const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The label/value pairs of the facts list, e.g. { Crop: 'Olive', Area: '12.5 ha' }. */
function facts(el: HTMLElement): Record<string, string> {
  return Object.fromEntries(
    Array.from(el.querySelectorAll('dl > div')).map((row) => [
      row.querySelector('dt')?.textContent?.trim() ?? '',
      row.querySelector('dd')?.textContent?.trim() ?? '',
    ]),
  );
}

describe('PropertyCard', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  describe('link to the details page', () => {
    it('makes the title one link to /properties/{id}', () => {
      const el = render();

      const links = el.querySelectorAll('a');
      expect(links.length).toBe(1);
      expect(links[0]?.getAttribute('href')).toBe('/properties/7f1c0d9e-0000-4000-8000-000000000001');
      expect(links[0]?.textContent).toBe('Quinta do Sol');
      expect(el.querySelector('h2 > a')).toBe(links[0]);
    });

    it('builds the link from the id even when the title has odd characters', () => {
      const el = render({ title: 'A/B ?x=1 #y' });

      expect(el.querySelector('a')?.getAttribute('href')).toBe('/properties/7f1c0d9e-0000-4000-8000-000000000001');
    });
  });

  it('shows every field the API returns, formatted', () => {
    const el = render();

    expect(el.querySelector('h2')?.textContent).toBe('Quinta do Sol');
    expect(text(el)).toContain('Approved');
    expect(facts(el)).toEqual({
      Crop: 'Olive',
      Area: '12.5 ha',
      Location: '38.7000, -9.1000', // four decimals, plain text
      Registered: 'Nov 29, 2026',
    });
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-29T10:15:30Z');
    expect(text(el)).toContain('Terraced grove near the river.');
  });

  it.each([
    [12, '12 ha'],
    [12.345, '12.35 ha'],
    [1234.5, '1,234.5 ha'],
    [0.5, '0.5 ha'],
  ])('formats an area of %s hectares as "%s"', (area, shown) => {
    expect(facts(render({ areaHectares: area }))['Area']).toBe(shown);
  });

  it.each([null, '', '   '])('omits the description when it is %j', (description) => {
    const el = render({ description });

    expect(el.querySelector('.card__description')).toBeNull();
  });

  it('omits the location instead of printing NaN when coordinates are unusable', () => {
    const el = render({ latitude: Number.NaN });

    expect(facts(el)).not.toHaveProperty('Location');
    expect(text(el)).not.toContain('NaN');
  });

  it('renders text from the API as text, never as markup', () => {
    const el = render({ title: '<img src=x onerror=alert(1)>', description: '<b>bold</b>' });

    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
    expect(el.querySelector('h2')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
