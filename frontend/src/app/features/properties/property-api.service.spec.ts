import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { PropertyApiService } from './property-api.service';
import { CreatePropertyRequest, Page, Property } from './property.model';

describe('PropertyApiService', () => {
  let service: PropertyApiService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PropertyApiService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('requests the given zero-based page with the fixed size and newest-first sort, and nothing else', () => {
    service.list({ page: 3, size: 12 }).subscribe();

    const req = backend.expectOne((r) => r.url === '/api/properties');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('size')).toBe('12');
    expect(req.request.params.get('sort')).toBe('createdAt,desc');
    expect(req.request.params.keys().sort()).toEqual(['page', 'size', 'sort']);
    expect(req.request.urlWithParams).toBe('/api/properties?page=3&size=12&sort=createdAt,desc');
    req.flush({ content: [], totalElements: 0, totalPages: 0, number: 3, size: 12 });
  });

  it('adds no credentials itself (the HTTP interceptors do that)', () => {
    service.list({ page: 0, size: 12 }).subscribe();

    const req = backend.expectOne((r) => r.url === '/api/properties');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 12 });
  });

  it('returns the page exactly as the API sent it', async () => {
    const property: Property = {
      id: '7f1c0d9e-0000-4000-8000-000000000001',
      title: 'Quinta do Sol',
      areaHectares: 12.5,
      latitude: 38.7,
      longitude: -9.1,
      cropType: 'Olive',
      description: null,
      status: 'SUBMITTED',
      createdAt: '2026-11-29T10:15:30Z',
    };
    const body: Page<Property> = { content: [property], totalElements: 25, totalPages: 3, number: 0, size: 12 };
    const result = firstValueFrom(service.list({ page: 0, size: 12 }));

    backend.expectOne((r) => r.url === '/api/properties').flush(body);

    expect(await result).toEqual(body);
  });

  it('passes HTTP failures through for the caller to handle', async () => {
    const result = firstValueFrom(service.list({ page: 0, size: 12 })).catch((e: { status: number }) => e.status);

    backend.expectOne((r) => r.url === '/api/properties').flush({}, { status: 403, statusText: 'Forbidden' });

    expect(await result).toBe(403);
  });

  describe('create', () => {
    const request: CreatePropertyRequest = {
      title: 'Quinta do Sol',
      areaHectares: 12.5,
      latitude: 38.7,
      longitude: -9.1,
      cropType: 'Olive',
      description: null,
    };
    const created: Property = {
      id: '7f1c0d9e-0000-4000-8000-000000000001',
      ...request,
      status: 'SUBMITTED',
      createdAt: '2026-11-30T09:00:00Z',
    };

    it('POSTs exactly the given body to /api/properties and returns the created property', async () => {
      const result = firstValueFrom(service.create(request));

      const req = backend.expectOne('/api/properties');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(request);
      expect(Object.keys(req.request.body as object).sort()).toEqual(
        ['areaHectares', 'cropType', 'description', 'latitude', 'longitude', 'title'],
      );
      req.flush(created, { status: 201, statusText: 'Created' });

      expect(await result).toEqual(created);
    });

    it('sends no ownership information and adds no credentials itself', () => {
      service.create(request).subscribe();

      const req = backend.expectOne('/api/properties');
      expect(JSON.stringify(req.request.body)).not.toMatch(/owner/i);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush(created);
    });

    it('passes HTTP failures through for the caller to handle', async () => {
      const result = firstValueFrom(service.create(request)).catch((e: { status: number }) => e.status);

      backend.expectOne('/api/properties').flush({}, { status: 400, statusText: 'Bad Request' });

      expect(await result).toBe(400);
    });
  });

  describe('get', () => {
    const id = '7f1c0d9e-0000-4000-8000-000000000001';
    const property: Property = {
      id,
      title: 'Quinta do Sol',
      areaHectares: 12.5,
      latitude: 38.7,
      longitude: -9.1,
      cropType: 'Olive',
      description: null,
      status: 'APPROVED',
      createdAt: '2026-11-29T10:15:30Z',
    };

    it('GETs /api/properties/{id} and returns the typed property', async () => {
      const result = firstValueFrom(service.get(id));

      const req = backend.expectOne(`/api/properties/${id}`);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.keys().length).toBe(0);
      expect(req.request.headers.has('Authorization')).toBe(false); // the interceptors add credentials
      req.flush(property);

      expect(await result).toEqual(property);
    });

    it('encodes the id, so a hostile value cannot change the path', () => {
      service.get('../reviews/latest?x=1#y').subscribe({ error: () => undefined });

      const req = backend.expectOne((r) => r.url.startsWith('/api/properties/'));
      expect(req.request.url).toBe('/api/properties/..%2Freviews%2Flatest%3Fx%3D1%23y');
      req.flush({}, { status: 404, statusText: 'Not Found' });
    });

    it('passes HTTP failures through for the caller to handle', async () => {
      const result = firstValueFrom(service.get(id)).catch((e: { status: number }) => e.status);

      backend.expectOne(`/api/properties/${id}`).flush({}, { status: 404, statusText: 'Not Found' });

      expect(await result).toBe(404);
    });
  });
});
