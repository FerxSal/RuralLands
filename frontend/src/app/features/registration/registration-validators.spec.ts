import { FormControl } from '@angular/forms';
import { greaterThan, maxDecimals, notBlank } from './registration-validators';

const run = (validator: (c: FormControl) => unknown, value: unknown) => validator(new FormControl(value));

describe('notBlank', () => {
  it.each(['', ' ', '   \t\n', null, undefined, 42])('rejects %j', (value) => {
    expect(run(notBlank, value)).toEqual({ required: true });
  });

  it.each(['a', ' a ', 'Quinta do Sol'])('accepts %j', (value) => {
    expect(run(notBlank, value)).toBeNull();
  });
});

describe('greaterThan', () => {
  const positive = greaterThan(0);

  it.each([0, -1, -0.0001])('rejects %s', (value) => {
    expect(run(positive, value)).toEqual({ greaterThan: { min: 0 } });
  });

  it.each([0.01, 1, 1_000_000])('accepts %s', (value) => {
    expect(run(positive, value)).toBeNull();
  });

  it('leaves empty values to the required rule', () => {
    expect(run(positive, null)).toBeNull();
  });
});

describe('maxDecimals(2) matches the NUMERIC(12,2) column', () => {
  const twoDecimals = maxDecimals(2);

  it.each([5, 0.5, 12.5, 12.35, 0.07, 0.1, 999_999.99, 1_000_000, 0.01])('accepts %s', (value) => {
    expect(run(twoDecimals, value)).toBeNull();
  });

  it.each([12.345, 1.005, 0.001, 0.123, 1e-10, 999_999.999])('rejects %s (the database would round it)', (value) => {
    expect(run(twoDecimals, value)).toEqual({ decimals: { places: 2 } });
  });

  it('ignores empty and non-finite values (other rules report them)', () => {
    expect(run(twoDecimals, null)).toBeNull();
    expect(run(twoDecimals, Number.NaN)).toBeNull();
    expect(run(twoDecimals, Number.POSITIVE_INFINITY)).toBeNull();
  });
});
