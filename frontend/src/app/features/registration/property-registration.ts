import { Component, ElementRef, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PropertyApiService } from '../properties/property-api.service';
import { CreatePropertyRequest } from '../properties/property.model';
import { HasUnsavedChanges } from './unsaved-changes.guard';
import { LIMITS, greaterThan, maxDecimals, notBlank } from './registration-validators';

type FieldName = 'title' | 'cropType' | 'description' | 'areaHectares' | 'latitude' | 'longitude';

/** Visual order, used to focus the first problem after a failed submit. */
const FIELD_ORDER: readonly FieldName[] = ['title', 'cropType', 'description', 'areaHectares', 'latitude', 'longitude'];

const LABELS: Record<FieldName, string> = {
  title: 'Title',
  cropType: 'Crop type',
  description: 'Description',
  areaHectares: 'Area',
  latitude: 'Latitude',
  longitude: 'Longitude',
};

export type SubmitErrorKind = 'rejected' | 'forbidden' | 'session' | 'uncertain' | 'unexpected';

interface SubmitError {
  message: string;
  /** The request may have reached the server: offer a way to check before trying again. */
  mayHaveBeenSaved: boolean;
}

const SUBMIT_ERRORS: Record<SubmitErrorKind, SubmitError> = {
  rejected: {
    message: 'The server rejected some of the values. Please review the form and try again.',
    mayHaveBeenSaved: false,
  },
  forbidden: { message: "Your account isn't allowed to register properties.", mayHaveBeenSaved: false },
  session: { message: "Your session has ended. You'll be asked to sign in again.", mayHaveBeenSaved: false },
  uncertain: {
    message:
      "We couldn't complete the registration, and the property may have been saved. Check your properties before submitting again, so it isn't registered twice.",
    mayHaveBeenSaved: true,
  },
  unexpected: { message: 'Something went wrong while registering the property. Please try again.', mayHaveBeenSaved: false },
};

/** Which kind of failure is this? Reads the HTTP status of the error the API layer raised. */
export function classifySubmitError(error: unknown): SubmitErrorKind {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return 'unexpected';
  if (status === 400) return 'rejected';
  if (status === 401) return 'session'; // the HTTP interceptors already refresh or sign in again
  if (status === 403) return 'forbidden';
  if (status === 0 || status >= 500) return 'uncertain'; // outcome unknown: the server may have saved it
  return 'unexpected';
}

/**
 * Landowner property registration. Validation here mirrors the backend so problems show up early; the backend stays the
 * authority (and its 400 carries no per-field detail, so it can only be reported in general terms).
 */
@Component({
  selector: 'app-property-registration',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './property-registration.html',
  styleUrl: './property-registration.scss',
})
export class PropertyRegistration implements HasUnsavedChanges {
  private readonly api = inject(PropertyApiService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly limits = LIMITS;

  protected readonly form = this.fb.group({
    title: ['', [notBlank, Validators.maxLength(LIMITS.titleMax)]],
    cropType: ['', [notBlank, Validators.maxLength(LIMITS.cropTypeMax)]],
    description: ['', [Validators.maxLength(LIMITS.descriptionMax)]],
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

  protected readonly submitting = signal(false);
  protected readonly submitAttempted = signal(false);
  protected readonly submitError = signal<SubmitError | null>(null);

  /** Set once the server accepted the registration, so leaving for the dashboard is not treated as discarding work. */
  private completed = false;

  /** Asked by the route's CanDeactivate guard. */
  canLeave(): boolean {
    if (this.completed) return true;
    if (this.submitting()) return false; // a request is in flight: wait for its outcome instead of losing it
    if (!this.form.dirty) return true;
    return window.confirm('Discard this registration? The information you entered will not be saved.');
  }

  protected submit(): void {
    if (this.submitting()) return; // double click / repeated Enter: exactly one request
    this.submitAttempted.set(true);
    this.submitError.set(null);

    const request = this.toRequest();
    if (this.form.invalid || request === null) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.submitting.set(true);
    this.api.create(request).subscribe({
      next: (property) => {
        // Stay "submitting" (button disabled) until the page is left, so nothing can send a second request.
        this.completed = true;
        void this.router.navigate(['/dashboard'], { state: { registered: property.title } });
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.submitError.set(SUBMIT_ERRORS[classifySubmitError(error)]);
      },
    });
  }

  /** The text to show under a field, only once the user has touched it or tried to submit. */
  protected error(name: FieldName): string | null {
    const control = this.form.controls[name];
    if (!control.invalid || !(control.touched || this.submitAttempted())) return null;
    return this.message(name);
  }

  protected describedBy(name: FieldName, hint = true): string | null {
    const ids = [hint ? `${name}-hint` : null, this.error(name) ? `${name}-error` : null].filter((id) => id !== null);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected descriptionLength(): number {
    return this.form.controls.description.value.length;
  }

  private message(name: FieldName): string | null {
    const errors = this.form.controls[name].errors;
    if (!errors) return null;
    const label = LABELS[name];
    if (errors['required']) return `${label} is required.`;
    if (errors['maxlength']) return `${label} must be at most ${(errors['maxlength'] as { requiredLength: number }).requiredLength} characters.`;
    if (errors['greaterThan']) return `${label} must be greater than 0.`;
    if (errors['decimals']) return `${label} can have at most ${LIMITS.areaDecimals} decimal places.`;
    if (name === 'areaHectares' && errors['max']) return `${label} must be at most 1,000,000 hectares.`;
    if (name === 'latitude' && (errors['min'] || errors['max'])) return 'Latitude must be between -90 and 90.';
    if (name === 'longitude' && (errors['min'] || errors['max'])) return 'Longitude must be between -180 and 180.';
    return `${label} is not valid.`;
  }

  /** Exactly the backend's six fields. Nothing about ownership is ever sent: the server derives it from the token. */
  private toRequest(): CreatePropertyRequest | null {
    const { title, cropType, description, areaHectares, latitude, longitude } = this.form.getRawValue();
    if (areaHectares === null || latitude === null || longitude === null) return null;
    const trimmedDescription = description.trim();
    return {
      title: title.trim(),
      areaHectares,
      latitude,
      longitude,
      cropType: cropType.trim(),
      description: trimmedDescription === '' ? null : trimmedDescription,
    };
  }

  private focusFirstInvalid(): void {
    const first = FIELD_ORDER.find((name) => this.form.controls[name].invalid);
    if (first) {
      this.host.nativeElement.querySelector<HTMLElement>(`#${first}`)?.focus();
    }
  }
}
