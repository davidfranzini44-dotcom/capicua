// Noche de dominó: a table with a day and an hour. Somebody sets it, shares the link in the
// group, people answer «Me apunto» or «No puedo», and the phone reminds everyone who is coming
// 15 minutes before and at the hour. The table itself is an ordinary private table that the
// first person to walk in opens. Pure rules here — the edge function does the I/O.

import type { Mode } from './domino.ts';
import { MODES, type CustomSettings } from './table.ts';

export const NIGHT = {
  /** Tables are 4 letters, tournaments 5, nights 6: one code box can tell them apart. */
  codeLength: 6,
  /** The hour somebody picks: at least this far ahead (so the 15-minute reminder means something)… */
  minLeadMs: 30 * 60_000,
  /** …and at most two weeks. */
  maxLeadMs: 14 * 24 * 3_600_000,
  /** The table can be opened from this long before the hour… */
  openBeforeMs: 15 * 60_000,
  /** …until this long after it. Then the night is over. */
  openForMs: 4 * 3_600_000,
  /** Nights one person may have waiting at the same time. */
  maxUpcoming: 3,
  /** People who can answer one night (yes or no). */
  maxGuests: 40,
  nameMin: 3,
  nameMax: 30,
} as const;

export interface NightSettings {
  name: string;
  mode: Mode;
  /** Epoch ms. */
  startsAt: number;
}

/** Tidy and check what the host typed. `null`: refused. */
export function validateNight(s: Partial<NightSettings>, now = Date.now()): NightSettings | null {
  const name = String(s.name ?? '').replace(/[\p{Cc}\u200b-\u200d\ufeff]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (name.length < NIGHT.nameMin || name.length > NIGHT.nameMax) return null;
  if (!s.mode || !MODES.includes(s.mode)) return null;
  // A minute of slack for the time it takes to press the button.
  if (!Number.isFinite(s.startsAt) || s.startsAt! < now + NIGHT.minLeadMs - 60_000 || s.startsAt! > now + NIGHT.maxLeadMs) return null;
  return { name, mode: s.mode, startsAt: Math.round(s.startsAt!) };
}

/** `upcoming`: still waiting for the day. `open`: the table can be opened. `over`: it's past. */
export type NightState = 'upcoming' | 'open' | 'over';

export function nightState(startsAt: number, now: number): NightState {
  if (now < startsAt - NIGHT.openBeforeMs) return 'upcoming';
  return now <= startsAt + NIGHT.openForMs ? 'open' : 'over';
}

/** The table a night opens: free, private, the house rules everybody knows. The host can't change them here. */
export const nightTable = (mode: Mode): Partial<CustomSettings> => ({
  mode, stake: 0, target: mode === '2v2' ? 200 : 100, turnSeconds: 25, visibility: 'private',
});

export const NIGHT_CODE = /^[A-Z]{6}$/;
