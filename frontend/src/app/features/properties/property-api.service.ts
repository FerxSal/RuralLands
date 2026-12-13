import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../core/config/api-config';
import { CreatePropertyRequest, Page, Property, UpdatePropertyRequest } from './property.model';

export interface PropertyPageRequest {
  /** Zero-based, as the backend expects. */
  page: number;
  size: number;
}

/** Newest first. Fixed on purpose: the backend does not validate arbitrary sort properties, so none comes from user input. */
const SORT = 'createdAt,desc';

/**
 * `GET /api/properties`. What the caller sees depends on the token (a landowner gets only their own properties, an
 * officer gets all); the server decides, and this service neither knows nor cares. The Bearer token is added by the
 * existing HTTP interceptors.
 */
@Injectable({ providedIn: 'root' })
export class PropertyApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = inject(API_BASE_URL);

  list({ page, size }: PropertyPageRequest): Observable<Page<Property>> {
    const params = new HttpParams().set('page', page).set('size', size).set('sort', SORT);
    return this.http.get<Page<Property>>(`${this.apiBase}/properties`, { params });
  }

  /**
   * `GET /api/properties/{id}`. The server answers 404 both for a property that does not exist and for one the caller may not
   * see (another landowner's, or a legacy one without owner), so the two cannot be told apart, by design.
   */
  get(id: string): Observable<Property> {
    return this.http.get<Property>(`${this.apiBase}/properties/${encodeURIComponent(id)}`);
  }

  /**
   * `POST /api/properties` (landowners only; the server decides). Not idempotent: sending it twice registers two properties,
   * so callers must prevent double submission themselves.
   */
  create(request: CreatePropertyRequest): Observable<Property> {
    return this.http.post<Property>(`${this.apiBase}/properties`, request);
  }

  /**
   * `PUT /api/properties/{id}` (the owning landowner only, while the property is not approved or rejected). A successful edit
   * sends the property back to SUBMITTED for review. Idempotent: repeating it stores the same values.
   */
  update(id: string, request: UpdatePropertyRequest): Observable<Property> {
    return this.http.put<Property>(`${this.apiBase}/properties/${encodeURIComponent(id)}`, request);
  }
}
