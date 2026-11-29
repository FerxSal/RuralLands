import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { PropertyApiService } from './property-api.service';
import { Page, Property } from './property.model';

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
});
