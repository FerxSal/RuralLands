import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { StatusBadge } from '../../shared/components/status-badge/status-badge';
import { AuthService } from '../../core/auth/auth.service';
import { AiReviewPanel } from '../officer-review/ai-review-panel';
import { DecisionPanel } from '../officer-review/decision-panel';
import { PropertyMapPanel } from '../officer-review/property-map-panel';
import { PropertyApiService } from '../properties/property-api.service';
import { Property, PropertyStatus } from '../properties/property.model';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DetailsErrorKind = 'notFound' | 'forbidden' | 'session' | 'network' | 'server' | 'unexpected';

interface ErrorView {
  kind: DetailsErrorKind;
  message: string;
  retryable: boolean;
}

const ERRORS: Record<DetailsErrorKind, ErrorView> = {
  // One message for "does not exist" and "not yours": the server deliberately does not distinguish them.
  notFound: {
    kind: 'notFound',
    message: 'Property not found. It may have been removed, or you may not have access to it.',
    retryable: false,
  },
  forbidden: {
    kind: 'forbidden',
    message: "Your account doesn't have access to the property registry. Contact an administrator if you think this is a mistake.",
    retryable: false,
  },
  session: { kind: 'session', message: "Your session has ended. You'll be asked to sign in again.", retryable: false },
  network: {
    kind: 'network',
    message: "We can't reach the server. Check your connection and try again.",
    retryable: true,
  },
  server: {
    kind: 'server',
    message: 'The server ran into a problem while loading this property. Please try again.',
    retryable: true,
  },
  unexpected: { kind: 'unexpected', message: 'Something went wrong while loading this property.', retryable: false },
};

/**
 * Which kind of failure is this? Reads the HTTP status of the error the API layer raised; Angular's resource wraps it in an
 * `Error` whose `cause` is that object.
 */
export function classifyDetailsError(error: unknown): DetailsErrorKind {
  const source = error instanceof Error && error.cause !== undefined ? error.cause : error;
  const status = (source as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return 'unexpected';
  if (status === 0) return 'network';
  if (status === 401) return 'session'; // the HTTP interceptors already refresh or sign in again
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status >= 500) return 'server';
  return 'unexpected';
}

const STATUS_NOTES: Record<PropertyStatus, string> = {
  SUBMITTED: 'Waiting for a registry officer to review it.',
  CORRECTIONS_REQUESTED: 'A registry officer asked for corrections before deciding.',
  APPROVED: 'Approved by a registry officer.',
  REJECTED: 'Rejected by a registry officer.',
};

type View =
  | { kind: 'loading' }
  | { kind: 'error'; error: ErrorView }
  | { kind: 'data'; property: Property };

/**
 * One property. What the caller may see is decided by the backend from the token (a landowner: their own; an officer: any).
 * Nothing here depends on the role, so there is nothing to hide in the UI.
 */
@Component({
  selector: 'app-property-details',
  imports: [DatePipe, DecimalPipe, RouterLink, StatusBadge, PropertyMapPanel, AiReviewPanel, DecisionPanel],
  templateUrl: './property-details.html',
  styleUrl: './property-details.scss',
})
export class PropertyDetails {
  private readonly api = inject(PropertyApiService);

  /** Shows the officer tools. A convenience: the API refuses reviews and decisions to anyone else. */
  protected readonly isOfficer = inject(AuthService).roles().includes('OFFICER');

  /** From the route (`/properties/:id`), bound by the router (`withComponentInputBinding`). */
  readonly id = input.required<string>();

  private readonly validId = computed(() => (UUID.test(this.id()) ? this.id() : undefined));

  // No id that could exist (e.g. /properties/abc): no request is sent at all.
  private readonly property = rxResource({
    params: () => this.validId(),
    stream: ({ params: id }) => this.api.get(id),
  });

  protected readonly view = computed<View>(() => {
    if (this.validId() === undefined) {
      return { kind: 'error', error: ERRORS.notFound };
    }
    if (this.property.status() === 'error') {
      return { kind: 'error', error: ERRORS[classifyDetailsError(this.property.error())] };
    }
    return this.property.hasValue() ? { kind: 'data', property: this.property.value() } : { kind: 'loading' };
  });

  protected readonly heading = computed(() => {
    const v = this.view();
    return v.kind === 'data' ? v.property.title : 'Property details';
  });

  protected statusNote(status: PropertyStatus): string {
    return STATUS_NOTES[status] ?? '';
  }

  protected description(property: Property): string | null {
    return property.description?.trim() || null;
  }

  protected hasLocation(property: Property): boolean {
    return Number.isFinite(property.latitude) && Number.isFinite(property.longitude);
  }

  /** After an officer decision the status changed; fetch the property again. */
  protected refresh(): void {
    this.property.reload();
  }

  protected retry(): void {
    this.property.reload();
  }
}
