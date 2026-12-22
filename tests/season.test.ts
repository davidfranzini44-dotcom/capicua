import { describe, expect, it } from 'vitest';
import { isNavidad } from '../src/lib/season';

// The December skin of «El patio»: on from 1 December to 6 January (Día de Reyes), off the rest of the year.
describe('isNavidad', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
  it('is on through December', () => {
    expect(isNavidad(at(2026, 12, 1))).toBe(true);
    expect(isNavidad(at(2026, 12, 24))).toBe(true);
    expect(isNavidad(at(2026, 12, 31))).toBe(true);
  });
  it('lasts until Día de Reyes', () => {
    expect(isNavidad(at(2027, 1, 1))).toBe(true);
    expect(isNavidad(at(2027, 1, 6))).toBe(true);
    expect(isNavidad(at(2027, 1, 7))).toBe(false);
  });
  it('is off the rest of the year', () => {
    expect(isNavidad(at(2026, 11, 30))).toBe(false);
    expect(isNavidad(at(2027, 2, 14))).toBe(false);
    expect(isNavidad(at(2027, 7, 4))).toBe(false);
  });
});
