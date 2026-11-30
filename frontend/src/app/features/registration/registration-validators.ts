import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Client-side mirrors of the backend's `CreatePropertyRequest` rules, so people see problems before submitting.
 * The server stays authoritative and re-checks everything.
 */

export const LIMITS = {
  titleMax: 200,
  cropTypeMax: 100,
  descriptionMax: 5000,
  areaMax: 1_000_000,
  areaDecimals: 2,
  latitudeMax: 90,
  longitudeMax: 180,
} as const;

/** Required text that is not only whitespace (Angular's `required` accepts "   "; the server's `@NotBlank` does not). */
export const notBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === 'string' && control.value.trim().length > 0 ? null : { required: true };

/** Strictly greater than `min` (the server's `@DecimalMin(inclusive = false)`). Empty values are left to `required`. */
export function greaterThan(min: number): ValidatorFn {
  return (control) => {
    const value = control.value as number | null;
    return value === null || value === undefined || value > min ? null : { greaterThan: { min } };
  };
}

/**
 * At most `places` decimal places. This is stricter than the backend's Bean Validation on purpose: the database column is
 * `NUMERIC(12,2)`, which silently rounds anything finer, so a value like 12.345 would be stored as something else than typed.
 * Comparing against the value rounded to `places` is exact for typed decimals and also rejects tiny values such as 1e-10.
 */
export function maxDecimals(places: number): ValidatorFn {
  return (control) => {
    const value = control.value as number | null;
    if (value === null || value === undefined || !Number.isFinite(value)) return null;
    return Number(value.toFixed(places)) === value ? null : { decimals: { places } };
  };
}
