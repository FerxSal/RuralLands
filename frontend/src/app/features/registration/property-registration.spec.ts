import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { apiErrorInterceptor } from '../../core/interceptors/api-error.interceptor';
import { Property } from '../properties/property.model';
import { PropertyRegistration, classifySubmitError } from './property-registration';

@Component({ template: '' })
class DashboardStub {}

const created: Property = {
  id: '7f1c0d9e-0000-4000-8000-000000000001',
  title: 'Quinta do Sol',
  areaHectares: 12.5,
  latitude: 38.7,
  longitude: -9.1,
  cropType: 'Olive',
  description: null,
  status: 'SUBMITTED',
  createdAt: '2026-11-30T09:00:00Z',
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'dashboard', component: DashboardStub }]),
      // Same error mapping as production, so failures arrive as the app really sees them.
      provideHttpClient(withInterceptors([apiErrorInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const fixture: ComponentFixture<PropertyRegistration> = TestBed.createComponent(PropertyRegistration);
  fixture.detectChanges();
  const backend = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const el = fixture.nativeElement as HTMLElement;

  const field = (id: string) => el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`) as HTMLInputElement;
  const set = (id: string, value: string, { blur = true } = {}) => {
    const input = field(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    if (blur) input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const fillValid = (overrides: Record<string, string> = {}) => {
    const values: Record<string, string> = {
      title: 'Quinta do Sol',
      cropType: 'Olive',
      description: 'Terraced grove',
      areaHectares: '12.5',
      latitude: '38.7',
      longitude: '-9.1',
      ...overrides,
    };
    for (const [id, value] of Object.entries(values)) set(id, value);
  };
  const submitButton = () => el.querySelector<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement;
  const submit = () => {
    submitButton().click();
    fixture.detectChanges();
  };
  const text = () => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const errorOf = (id: string) => el.querySelector(`#${id}-error`)?.textContent?.trim() ?? null;
  const pending = (): TestRequest[] => backend.match((r) => r.url === '/api/properties');
  const only = (): TestRequest => {
    const requests = pending();
    expect(requests.length).toBe(1);
    return requests[0] as TestRequest;
  };
  const fail = (status: number) => {
    const req = only();
    if (status === 0) req.error(new ProgressEvent('error'));
    else req.flush({ title: 'x', status, detail: 'internal detail' }, { status, statusText: 'x' });
    fixture.detectChanges();
  };

  return { fixture, el, backend, router, navigate, field, set, fillValid, submit, submitButton, text, errorOf, only, pending, fail };
}

describe('PropertyRegistration', () => {
  describe('initial state', () => {
    it('shows an empty, labelled form with no errors and an enabled submit button', () => {
      const t = setup();

      expect(t.el.querySelector('h1')?.textContent).toBe('Register property');
      for (const [id, label] of [
        ['title', 'Title'], ['cropType', 'Crop type'], ['description', 'Description'],
        ['areaHectares', 'Area (hectares)'], ['latitude', 'Latitude'], ['longitude', 'Longitude'],
      ]) {
        expect(t.el.querySelector(`label[for="${id}"]`)?.textContent).toContain(label);
        expect(t.field(id).value).toBe('');
      }
      expect(t.el.querySelectorAll('.field__error').length).toBe(0);
      expect(t.el.querySelector('[role="alert"]')).toBeNull();
      expect(t.submitButton().disabled).toBe(false);
      expect(t.submitButton().textContent?.trim()).toBe('Register property');
      expect(t.text()).toContain('0 / 5000 characters');
    });

    it('has a Cancel link back to the dashboard', () => {
      const t = setup();

      expect(t.el.querySelector('a.button--secondary')?.getAttribute('href')).toBe('/dashboard');
    });

    it('offers no ownership field of any kind', () => {
      const t = setup();

      expect(t.el.querySelectorAll('input, textarea, select').length).toBe(6);
      expect(t.el.innerHTML).not.toMatch(/owner/i);
    });
  });

  describe('required fields', () => {
    it('blocks an empty submit, sends nothing, shows what is missing and focuses the first problem', () => {
      const t = setup();

      t.submit();

      expect(t.pending().length).toBe(0);
      expect(t.errorOf('title')).toBe('Title is required.');
      expect(t.errorOf('cropType')).toBe('Crop type is required.');
      expect(t.errorOf('areaHectares')).toBe('Area is required.');
      expect(t.errorOf('latitude')).toBe('Latitude is required.');
      expect(t.errorOf('longitude')).toBe('Longitude is required.');
      expect(t.errorOf('description')).toBeNull(); // optional
      expect(t.field('title').getAttribute('aria-invalid')).toBe('true');
      expect(t.field('title').getAttribute('aria-describedby')).toContain('title-error');
      expect(document.activeElement).toBe(t.field('title'));
    });

    it('focuses the first invalid field in visual order, not just the first one', () => {
      const t = setup();
      t.fillValid({ areaHectares: '' });

      t.submit();

      expect(document.activeElement).toBe(t.field('areaHectares'));
    });

    it.each(['', ' ', '    '])('treats a title of %j as missing', (value) => {
      const t = setup();
      t.fillValid({ title: value });

      t.submit();

      expect(t.errorOf('title')).toBe('Title is required.');
      expect(t.pending().length).toBe(0);
    });

    it('treats a whitespace-only crop type as missing', () => {
      const t = setup();
      t.fillValid({ cropType: '   ' });

      t.submit();

      expect(t.errorOf('cropType')).toBe('Crop type is required.');
    });

    it('shows an error as soon as a touched field is left empty, before any submit', () => {
      const t = setup();

      t.set('title', '');

      expect(t.errorOf('title')).toBe('Title is required.');
      expect(t.errorOf('cropType')).toBeNull(); // untouched fields stay quiet
    });

    it('clears an error as soon as the value is fixed', () => {
      const t = setup();
      t.set('title', '');
      expect(t.errorOf('title')).not.toBeNull();

      t.set('title', 'Quinta');

      expect(t.errorOf('title')).toBeNull();
      expect(t.field('title').getAttribute('aria-invalid')).toBeNull();
    });
  });

  describe('text length limits (same as the backend)', () => {
    it.each([
      ['title', 200, 'Title must be at most 200 characters.'],
      ['cropType', 100, 'Crop type must be at most 100 characters.'],
      ['description', 5000, 'Description must be at most 5000 characters.'],
    ])('%s accepts exactly %s characters and rejects one more', (id, max, message) => {
      const t = setup();
      t.fillValid({ [id]: 'x'.repeat(max) });
      expect(t.errorOf(id)).toBeNull();

      t.set(id, 'x'.repeat(max + 1));

      expect(t.errorOf(id)).toBe(message);
    });

    it('counts description characters', () => {
      const t = setup();

      t.set('description', 'x'.repeat(42));

      expect(t.text()).toContain('42 / 5000 characters');
    });
  });

  describe('area', () => {
    it.each([
      ['0', 'Area must be greater than 0.'],
      ['-1', 'Area must be greater than 0.'],
      ['-0.01', 'Area must be greater than 0.'],
      ['1000000.01', 'Area must be at most 1,000,000 hectares.'],
      ['2000000', 'Area must be at most 1,000,000 hectares.'],
      ['12.345', 'Area can have at most 2 decimal places.'],
      ['0.001', 'Area can have at most 2 decimal places.'],
      ['', 'Area is required.'],
      ['abc', 'Area is required.'], // a number field yields nothing for text
    ])('rejects %j', (value, message) => {
      const t = setup();

      t.set('areaHectares', value);

      expect(t.errorOf('areaHectares')).toBe(message);
    });

    it.each(['0.01', '0.5', '1', '12.5', '12.35', '999999.99', '1000000', '1e3'])('accepts %j', (value) => {
      const t = setup();

      t.set('areaHectares', value);

      expect(t.errorOf('areaHectares')).toBeNull();
    });
  });

  describe('latitude and longitude', () => {
    it.each([
      ['latitude', '90.0001', 'Latitude must be between -90 and 90.'],
      ['latitude', '-90.0001', 'Latitude must be between -90 and 90.'],
      ['latitude', '180', 'Latitude must be between -90 and 90.'],
      ['latitude', 'north', 'Latitude is required.'],
      ['longitude', '180.0001', 'Longitude must be between -180 and 180.'],
      ['longitude', '-180.0001', 'Longitude must be between -180 and 180.'],
      ['longitude', '', 'Longitude is required.'],
    ])('%s %j is rejected', (id, value, message) => {
      const t = setup();

      t.set(id, value);

      expect(t.errorOf(id)).toBe(message);
    });

    it.each([
      ['latitude', '90'], ['latitude', '-90'], ['latitude', '0'], ['latitude', '38.123456'],
      ['longitude', '180'], ['longitude', '-180'], ['longitude', '0'], ['longitude', '-9.139337'],
    ])('%s %j is accepted', (id, value) => {
      const t = setup();

      t.set(id, value);

      expect(t.errorOf(id)).toBeNull();
    });
  });

  describe('submission', () => {
    it('POSTs exactly the six backend fields, trimmed, with numbers as numbers and no ownership data', () => {
      const t = setup();
      t.fillValid({ title: '  Quinta do Sol  ', cropType: ' Olive ', description: '  Terraced grove  ' });

      t.submit();

      const req = t.only();
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        title: 'Quinta do Sol',
        areaHectares: 12.5,
        latitude: 38.7,
        longitude: -9.1,
        cropType: 'Olive',
        description: 'Terraced grove',
      });
      expect(Object.keys(req.request.body as object).sort()).toEqual(
        ['areaHectares', 'cropType', 'description', 'latitude', 'longitude', 'title'],
      );
      expect(JSON.stringify(req.request.body)).not.toMatch(/owner/i);
      req.flush(created, { status: 201, statusText: 'Created' });
    });

    it.each(['', '   ', '\n\t '])('sends a blank description (%j) as null, never as an empty string', (blank) => {
      const t = setup();
      t.fillValid({ description: blank });

      t.submit();

      expect((t.only().request.body as { description: unknown }).description).toBeNull();
    });

    it('accepts the boundary values together', () => {
      const t = setup();
      t.fillValid({ areaHectares: '1000000', latitude: '-90', longitude: '180', title: 'x'.repeat(200), cropType: 'y'.repeat(100) });

      t.submit();

      expect((t.only().request.body as { latitude: number }).latitude).toBe(-90);
    });

    it('on success goes to the dashboard, telling it which property was registered', () => {
      const t = setup();
      t.fillValid();
      t.submit();

      t.only().flush(created, { status: 201, statusText: 'Created' });

      expect(t.navigate).toHaveBeenCalledTimes(1);
      expect(t.navigate).toHaveBeenCalledWith(['/dashboard'], { state: { registered: 'Quinta do Sol' } });
    });

    it('stays locked after success until the page is left, so nothing can register it twice', () => {
      const t = setup();
      t.fillValid();
      t.submit();
      t.only().flush(created, { status: 201, statusText: 'Created' });
      t.fixture.detectChanges();

      t.submit();

      expect(t.submitButton().disabled).toBe(true);
      expect(t.pending().length).toBe(0);
    });
  });

  describe('duplicate submission', () => {
    it('sends one request however often submit is triggered while it is in flight', () => {
      const t = setup();
      t.fillValid();

      t.submit();
      t.submit();
      t.submit();
      t.el.querySelector('form')?.dispatchEvent(new Event('submit'));
      t.el.querySelector('form')?.dispatchEvent(new Event('submit'));
      t.fixture.detectChanges();

      expect(t.pending().length).toBe(1);
      t.pending().forEach((r) => r.flush(created, { status: 201, statusText: 'Created' }));
    });

    it('shows a busy button and locks the fields while waiting', () => {
      const t = setup();
      t.fillValid();

      t.submit();

      expect(t.submitButton().disabled).toBe(true);
      expect(t.submitButton().textContent?.trim()).toBe('Registering…');
      expect(Array.from(t.el.querySelectorAll('fieldset')).every((f) => f.disabled)).toBe(true);
      t.only().flush(created, { status: 201, statusText: 'Created' });
    });

    it('allows exactly one new attempt after a failure', () => {
      const t = setup();
      t.fillValid();
      t.submit();
      t.fail(503);

      t.submit();

      expect(t.pending().length).toBe(1);
      t.pending().forEach((r) => r.flush(created, { status: 201, statusText: 'Created' }));
    });
  });

  describe('failures', () => {
    function failed(status: number) {
      const t = setup();
      t.fillValid({ title: 'My farm', description: 'Keep me' });
      t.submit();
      t.fail(status);
      return t;
    }

    it('400: a general message (the server sends no per-field detail), and nothing the user typed is lost', () => {
      const t = failed(400);

      expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('The server rejected some of the values');
      expect(t.text()).not.toContain('internal detail');
      expect(t.field('title').value).toBe('My farm');
      expect(t.field('description').value).toBe('Keep me');
      expect(t.submitButton().disabled).toBe(false);
      expect(t.navigate).not.toHaveBeenCalled();
    });

    it('403: says the account may not register, without offering a way around it', () => {
      const t = failed(403);

      expect(t.el.querySelector('[role="alert"]')?.textContent).toContain("isn't allowed to register properties");
      expect(t.el.querySelector('[role="alert"] a')).toBeNull();
      expect(t.navigate).not.toHaveBeenCalled();
    });

    it('401: explains the session ended (the interceptors sign the user in again)', () => {
      const t = failed(401);

      expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('session has ended');
      expect(t.field('title').value).toBe('My farm');
    });

    it.each([0, 500, 502, 503, 504])('%s: warns it may have been saved and links to the property list', (status) => {
      const t = failed(status);

      const alert = t.el.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('may have been saved');
      expect(alert?.textContent).toContain('registered twice');
      expect(alert?.querySelector('a')?.getAttribute('href')).toBe('/dashboard');
      expect(t.text()).not.toContain('internal detail');
      expect(t.field('title').value).toBe('My farm');
      expect(t.submitButton().disabled).toBe(false);
    });

    it.each([404, 409, 418])('%s: a generic message', (status) => {
      const t = failed(status);

      expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('Something went wrong');
    });

    it('clears the previous error when submitting again', () => {
      const t = failed(503);

      t.submit();
      t.fixture.detectChanges();

      expect(t.el.querySelector('[role="alert"]')).toBeNull();
      t.pending().forEach((r) => r.flush(created, { status: 201, statusText: 'Created' }));
    });

    it.each([
      [{ status: 400 }, 'rejected'], [{ status: 401 }, 'session'], [{ status: 403 }, 'forbidden'],
      [{ status: 0 }, 'uncertain'], [{ status: 500 }, 'uncertain'], [{ status: 503 }, 'uncertain'],
      [{ status: 404 }, 'unexpected'], [new Error('bug'), 'unexpected'], [null, 'unexpected'], ['x', 'unexpected'],
    ])('classifySubmitError(%j) = %s', (error, kind) => {
      expect(classifySubmitError(error)).toBe(kind);
    });
  });

  describe('leaving the page', () => {
    afterEach(() => vi.restoreAllMocks());

    it('lets an untouched form go without asking', () => {
      const t = setup();
      const confirm = vi.spyOn(window, 'confirm');

      expect(t.fixture.componentInstance.canLeave()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('asks before discarding typed input, and respects the answer', () => {
      const t = setup();
      t.set('title', 'Half done');
      const confirm = vi.spyOn(window, 'confirm');

      confirm.mockReturnValueOnce(false);
      expect(t.fixture.componentInstance.canLeave()).toBe(false);
      confirm.mockReturnValueOnce(true);
      expect(t.fixture.componentInstance.canLeave()).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(2);
    });

    it('does not let the page be left while a request is in flight (no asking, no losing the outcome)', () => {
      const t = setup();
      t.fillValid();
      t.submit();
      const confirm = vi.spyOn(window, 'confirm');

      expect(t.fixture.componentInstance.canLeave()).toBe(false);
      expect(confirm).not.toHaveBeenCalled();
      t.only().flush(created, { status: 201, statusText: 'Created' });
    });

    it('lets go without asking once the registration succeeded', () => {
      const t = setup();
      t.fillValid();
      t.submit();
      t.only().flush(created, { status: 201, statusText: 'Created' });
      const confirm = vi.spyOn(window, 'confirm');

      expect(t.fixture.componentInstance.canLeave()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('still asks after a failed attempt, because the input has not been saved', () => {
      const t = setup();
      t.fillValid();
      t.submit();
      t.fail(500);
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

      expect(t.fixture.componentInstance.canLeave()).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(1);
    });
  });

  it('renders text a user typed as text, never as markup', () => {
    const t = setup();

    t.set('title', '<img src=x onerror=alert(1)>');
    t.submit();

    expect(t.el.querySelector('img')).toBeNull();
  });
});
