import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { API_BASE_URL } from '../../core/config/api-config';
import { AiReview, Decision, DecisionRequest } from './review.model';

/** Officer-only endpoints (`/api/properties/{id}/reviews` and `/decisions`). The API enforces the role; the UI only hides them. */
@Injectable({ providedIn: 'root' })
export class OfficerReviewApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = inject(API_BASE_URL);

  private url(propertyId: string, part: string): string {
    return `${this.apiBase}/properties/${encodeURIComponent(propertyId)}/${part}`;
  }

  /** The latest AI review, or `null` when none was run yet (the server answers 404). */
  latestReview(propertyId: string): Observable<AiReview | null> {
    return this.http.get<AiReview>(this.url(propertyId, 'reviews/latest')).pipe(
      catchError((error: unknown) =>
        (error as { status?: number } | null)?.status === 404 ? of(null) : throwError(() => error),
      ),
    );
  }

  /** Runs the AI (or returns a review from the last minute). Costs a model call, so callers must prevent double clicks. */
  runReview(propertyId: string): Observable<AiReview> {
    return this.http.post<AiReview>(this.url(propertyId, 'reviews'), null);
  }

  history(propertyId: string): Observable<Decision[]> {
    return this.http.get<Decision[]>(this.url(propertyId, 'decisions'));
  }

  /** Not idempotent: a second call records a second decision (or 409s once the property is closed). */
  decide(propertyId: string, request: DecisionRequest): Observable<Decision> {
    return this.http.post<Decision>(this.url(propertyId, 'decisions'), request);
  }
}
