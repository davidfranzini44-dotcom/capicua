// Noche de dominó: the rules both sides share (what a host may set, when the table opens) and the
// phone's side of it (the link, the day and hour picker, the countdown).
import { describe, expect, it } from 'vitest';
import { NIGHT, NIGHT_CODE, nightState, nightTable, validateNight } from '../supabase/functions/_shared/night.ts';
import { nextWeek, TOURNAMENT } from '../supabase/functions/_shared/tournament.ts';
import { nightCodeFrom, nightDays, nightHour, nightMoment, nightTimeOk, nightWhen, untilParts } from '../src/lib/nights';
import { linkInvite } from '../src/lib/inviteLink';
import { keptAuthParams } from '../src/lib/supabase';

const NOW = new Date(2027, 0, 1, 15, 0, 0).getTime();
const HOUR = 3_600_000;
const MIN = 60_000;

describe('what a host may set', () => {
  const ok = { name: 'Viernes de dominó', mode: '2v2' as const, startsAt: NOW + 5 * HOUR };

  it('a name, a mode and an hour ahead', () => {
    expect(validateNight(ok, NOW)).toEqual(ok);
  });

  it('tidies the name', () => {
    expect(validateNight({ ...ok, name: '  Viernes \n de   dominó\u200b ' }, NOW)?.name).toBe('Viernes de dominó');
  });

  it('refuses a name too short or too long', () => {
    expect(validateNight({ ...ok, name: 'ab' }, NOW)).toBeNull();
    expect(validateNight({ ...ok, name: 'x'.repeat(NIGHT.nameMax + 1) }, NOW)).toBeNull();
    expect(validateNight({ ...ok, name: 'x'.repeat(NIGHT.nameMax) }, NOW)).not.toBeNull();
  });

  it('refuses a mode that is not one', () => {
    expect(validateNight({ ...ok, mode: 'arcade' as never }, NOW)).toBeNull();
    expect(validateNight({ name: ok.name, startsAt: ok.startsAt }, NOW)).toBeNull();
  });

  it('the hour: at least half an hour ahead (a minute of slack), at most two weeks', () => {
    expect(validateNight({ ...ok, startsAt: NOW + 10 * MIN }, NOW)).toBeNull();
    expect(validateNight({ ...ok, startsAt: NOW + NIGHT.minLeadMs - 30_000 }, NOW)).not.toBeNull();
    expect(validateNight({ ...ok, startsAt: NOW + NIGHT.maxLeadMs }, NOW)).not.toBeNull();
    expect(validateNight({ ...ok, startsAt: NOW + NIGHT.maxLeadMs + MIN }, NOW)).toBeNull();
    expect(validateNight({ ...ok, startsAt: NaN }, NOW)).toBeNull();
    expect(validateNight({ ...ok, startsAt: NOW - HOUR }, NOW)).toBeNull();
  });
});

describe('when the table opens', () => {
  const at = NOW + 2 * HOUR;

  it('upcoming until 15 minutes before, open until 4 hours after, then over', () => {
    expect(nightState(at, at - 16 * MIN)).toBe('upcoming');
    expect(nightState(at, at - 15 * MIN)).toBe('open');
    expect(nightState(at, at)).toBe('open');
    expect(nightState(at, at + 4 * HOUR)).toBe('open');
    expect(nightState(at, at + 4 * HOUR + 1)).toBe('over');
  });

  it('the table is free and private, with the house target for the mode', () => {
    expect(nightTable('2v2')).toMatchObject({ mode: '2v2', stake: 0, target: 200, visibility: 'private' });
    expect(nightTable('1v1')).toMatchObject({ mode: '1v1', stake: 0, target: 100, visibility: 'private' });
    expect(nightTable('ffa')).toMatchObject({ mode: 'ffa', stake: 0, target: 100, visibility: 'private' });
  });
});

describe("a night's link", () => {
  it('six letters, upper or lower case', () => {
    expect(nightCodeFrom('?noche=QWERTY')).toBe('QWERTY');
    expect(nightCodeFrom('?utm=x&noche=qwerty')).toBe('QWERTY');
    expect(NIGHT_CODE.test('QWERTY')).toBe(true);
  });

  it('anything else is not a night', () => {
    for (const bad of ['', '?noche=', '?noche=ABCDE', '?noche=ABCDEFG', '?noche=ABC1EF', '?noche=AB%20DEF', '?sala=KSNP', '?noche=<b>abc']) {
      expect(nightCodeFrom(bad)).toBeNull();
    }
  });

  it('is an invitation for someone not signed in — after a table, before a tournament', () => {
    expect(linkInvite('?noche=qwerty')).toEqual({ kind: 'night', code: 'QWERTY' });
    expect(linkInvite('?noche=QWERTY&sala=KSNP')).toEqual({ kind: 'table', code: 'KSNP' });
    expect(linkInvite('?noche=ABC')).toBeNull();
  });

  it('survives the round trip to Google', () => {
    expect(keptAuthParams('?noche=QWERTY&error=access_denied')).toBe('noche=QWERTY');
  });
});

describe('picking the day and the hour', () => {
  it('seven days from today, each at its own midnight', () => {
    const days = nightDays(NOW);
    expect(days).toHaveLength(7);
    expect(new Date(days[0]).getHours()).toBe(0);
    expect(new Date(days[0]).getDate()).toBe(1);
    expect(new Date(days[6]).getDate()).toBe(7);
    // The month turns over without skipping or repeating a day.
    const end = nightDays(new Date(2027, 0, 29, 23, 30).getTime());
    expect(end.map((d) => new Date(d).getDate())).toEqual([29, 30, 31, 1, 2, 3, 4]);
  });

  it('a day and a clock time make one moment', () => {
    const at = nightMoment(nightDays(NOW)[2], '20:30');
    expect(new Date(at).getDate()).toBe(3);
    expect(new Date(at).getHours()).toBe(20);
    expect(new Date(at).getMinutes()).toBe(30);
    expect(nightMoment(nightDays(NOW)[0], '')).toBeNaN();
    expect(nightMoment(nightDays(NOW)[0], 'ocho')).toBeNaN();
  });

  it('only a time the server will take', () => {
    expect(nightTimeOk(NOW + 20 * MIN, NOW)).toBe(false);
    expect(nightTimeOk(NOW + NIGHT.minLeadMs, NOW)).toBe(true);
    expect(nightTimeOk(NOW + NIGHT.maxLeadMs + 1, NOW)).toBe(false);
    expect(nightTimeOk(NaN, NOW)).toBe(false);
    // Today at 8 pm, asked at 7:45 pm: too soon. Asked at 3 pm: fine.
    const tonight = nightMoment(nightDays(NOW)[0], '20:00');
    expect(nightTimeOk(tonight, NOW)).toBe(true);
    expect(nightTimeOk(tonight, tonight - 15 * MIN)).toBe(false);
  });

  it('the hour reads in one piece (no line break inside "8:00 p. m.")', () => {
    const at = nightMoment(nightDays(NOW)[0], '20:00');
    for (const lang of ['es', 'en'] as const) {
      expect(nightHour(at, lang)).toMatch(/^8:00/);
      expect(nightHour(at, lang)).not.toMatch(/ /);
      expect(nightWhen(at, lang).endsWith(nightHour(at, lang))).toBe(true);
    }
  });
});

describe('how long until the hour', () => {
  it('days, hours or minutes — whichever fits', () => {
    expect(untilParts(NOW + 3 * 24 * HOUR, NOW)).toEqual({ n: 3, unit: 'days' });
    expect(untilParts(NOW + 36 * HOUR, NOW)).toEqual({ n: 2, unit: 'days' });
    expect(untilParts(NOW + 5 * HOUR, NOW)).toEqual({ n: 5, unit: 'hours' });
    expect(untilParts(NOW + 90 * MIN, NOW)).toEqual({ n: 2, unit: 'hours' });
    expect(untilParts(NOW + 14 * MIN + 1, NOW)).toEqual({ n: 15, unit: 'minutes' });
    expect(untilParts(NOW + 1, NOW)).toEqual({ n: 1, unit: 'minutes' });
  });

  it('nothing once the hour has come', () => {
    expect(untilParts(NOW, NOW)).toBeNull();
    expect(untilParts(NOW - MIN, NOW)).toBeNull();
  });
});

describe('a weekly tournament comes back', () => {
  const WEEK = 7 * 24 * HOUR;

  it('the same weekday and hour, seven days on', () => {
    expect(nextWeek(NOW, NOW)).toBe(NOW + WEEK);
    expect(nextWeek(NOW, NOW + 2 * HOUR)).toBe(NOW + WEEK);
  });

  it('after a long stop: the first one still comfortably ahead', () => {
    expect(nextWeek(NOW, NOW + 3 * WEEK + HOUR)).toBe(NOW + 4 * WEEK);
    // Right at the edge of next week's start: not that one, the one after.
    expect(nextWeek(NOW, NOW + WEEK - TOURNAMENT.minLeadMs + 1)).toBe(NOW + 2 * WEEK);
  });
});
