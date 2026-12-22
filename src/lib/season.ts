// The Christmas skin of «El patio» is on from 1 December to 6 January (Día de Reyes), by the player's own clock.
export function isNavidad(now: Date): boolean {
  const month = now.getMonth();
  return month === 11 || (month === 0 && now.getDate() <= 6);
}
