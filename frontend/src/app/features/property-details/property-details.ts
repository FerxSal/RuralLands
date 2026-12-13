import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StatusBadge } from '../../shared/components/status-badge/status-badge';
import { AuthService } from '../../core/auth/auth.service';
import { AiReviewPanel } from '../officer-review/ai-review-panel';
import { DecisionPanel } from '../officer-review/decision-panel';
import { PropertyMapPanel } from '../officer-review/property-map-panel';
import { PropertyApiService } from '../properties/property-api.service';
import { LIMITS, greaterThan, maxDecimals, notBlank } from '../registration/registration-validators';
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

type SaveErrorKind = 'rejected' | 'locked' | 'notFound' | 'session' | 'network' | 'unexpected';

const SAVE_ERRORS: Record<SaveErrorKind, string> = {
  rejected: 'The server rejected some of the values. Please review them and try again.',
  locked: 'This property was already approved or rejected, so it can no longer be edited.',
  notFound: 'Property not found. It may have been removed, or you may not have access to it.',
  session: "Your session has ended. You'll be asked to sign in again.",
  network: "We can't reach the server. Check your connection and try again.",
  unexpected: 'Something went wrong while saving. Please try again.',
};

/** Which kind of failure is this? Reads the HTTP status of the error the API layer raised. */
export function classifySaveError(error: unknown): SaveErrorKind {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 400) return 'rejected';
  if (status === 401) return 'session'; // the HTTP interceptors already refresh or sign in again
  if (status === 404) return 'notFound';
  if (status === 409) return 'locked';
  if (status === 0) return 'network';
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
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, RouterLink, StatusBadge, PropertyMapPanel, AiReviewPanel, DecisionPanel],
  templateUrl: './property-details.html',
  styleUrl: './property-details.scss',
})
export class PropertyDetails {
  private readonly api = inject(PropertyApiService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Shows the officer tools. A convenience: the API refuses reviews and decisions to anyone else. */
  private readonly roles = inject(AuthService).roles();
  protected readonly isOfficer = this.roles.includes('OFFICER');
  /** Shows the Update button. A convenience: the API only lets the owning landowner edit, and only while still open. */
  private readonly isLandowner = this.roles.includes('LANDOWNER');

  protected readonly limits = LIMITS;
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly form = this.fb.group({
    cropType: ['', [notBlank, Validators.maxLength(LIMITS.cropTypeMax)]],
    areaHectares: this.fb.control<number | null>(null, [
      Validators.required,
      greaterThan(0),
      Validators.max(LIMITS.areaMax),
      maxDecimals(LIMITS.areaDecimals),
    ]),
    latitude: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(-LIMITS.latitudeMax),
      Validators.max(LIMITS.latitudeMax),
    ]),
    longitude: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(-LIMITS.longitudeMax),
      Validators.max(LIMITS.longitudeMax),
    ]),
  });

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

  protected canEdit(property: Property): boolean {
    return this.isLandowner && (property.status === 'SUBMITTED' || property.status === 'CORRECTIONS_REQUESTED');
  }

  protected startEdit(property: Property): void {
    this.form.reset({
      cropType: property.cropType,
      areaHectares: property.areaHectares,
      latitude: Number.isFinite(property.latitude) ? property.latitude : null,
      longitude: Number.isFinite(property.longitude) ? property.longitude : null,
    });
    this.saveError.set(null);
    this.editing.set(true);
  }

  protected cancelEdit(): void {
    if (this.saving()) return;
    this.editing.set(false);
  }

  protected save(property: Property): void {
    if (this.saving()) return; // one request at a time
    this.saveError.set(null);
    const { cropType, areaHectares, latitude, longitude } = this.form.getRawValue();
    if (this.form.invalid || areaHectares === null || latitude === null || longitude === null) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.api.update(property.id, { cropType: cropType.trim(), areaHectares, latitude, longitude }).subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(false);
        this.property.reload(); // the status goes back to SUBMITTED, so show what the server now holds
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.saveError.set(SAVE_ERRORS[classifySaveError(error)]);
      },
    });
  }

  protected invalid(name: 'cropType' | 'areaHectares' | 'latitude' | 'longitude'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }
}
