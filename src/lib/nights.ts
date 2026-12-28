// Noche de dominó: a table set for a day and an hour, shared as a link (…/?noche=ABCDEF).
// The server keeps the list of who's coming and reminds them 15 minutes before; from then on
// the first one in opens the table and the rest sit down at it (see night_* in the game function).
import type { Mode } from '../../supabase/functions/_shared/domino.ts';
import { NIGHT, NIGHT_CODE, type NightState } from '../../supabase/functions/_shared/night.ts';
import type { Lang } from '../i18n';
import { api } from './supabase';

export interface NightPerson { id: string; name: string; avatar: string | null }

/** The night as someone signed in sees it (`night_peek`, `night_answer`). */
export interface NightView {
  code: string; name: string; mode: Mode; startsAt: number; host: string; isHost: boolean;
  cancelled: boolean; state: NightState;
  going: NightPerson[]; declined: number;
  me: 'going' | 'no' | null;
  /** The night's table, once somebody opened it. */
  table: { code: string; phase: 'lobby' | 'ready' | 'countdown' | 'playing'; seated: number; seats: number } | null;
}

/** What the link shows before signing in (`night_look`). */
export interface NightLook { code: string; name: string; mode: string; startsAt: number; host: string; going: number; cancelled: boolean; state: NightState }

/** A line on the home screen (`my_nights`). */
export interface NightCard { code: string; name: string; mode: Mode; startsAt: number; host: string; isHost: boolean; going: number; state: NightState }

export const loadMyNights = () => api<{ nights: NightCard[] }>('my_nights').then((r) => r.nights);

/** The night code in the address bar, if there is one. */
export function nightCodeFrom(search = location.search): string | null {
  const code = new URLSearchParams(search).get('noche')?.trim().toUpperCase();
  return code && NIGHT_CODE.test(code) ? code : null;
}
export const nightUrl = (code: string) => `${location.origin}/?noche=${code}`;

const locale = (lang: Lang) => (lang === 'es' ? 'es-DO' : 'en-US');

/** "8:00 p. m.", kept in one piece: the spaces inside don't break the line ("8:00 p." / "m."). */
export function nightHour(at: number, lang: Lang): string {
  return new Date(at).toLocaleTimeString(locale(lang), { hour: 'numeric', minute: '2-digit' }).replace(/\s+/g, '\u00a0');
}
/** "viernes 2 de enero, 8:00 p. m." */
export function nightWhen(at: number, lang: Lang): string {
  return `${new Date(at).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long' })}, ${nightHour(at, lang)}`;
}
/** "vie 8:00 p. m." (the home screen's line). */
export function nightWhenShort(at: number, lang: Lang): string {
  return `${new Date(at).toLocaleDateString(locale(lang), { weekday: 'short' }).replace('.', '')} ${nightHour(at, lang)}`;
}

/** How long until the hour, in the biggest unit that fits: days, hours or minutes. */
export function untilParts(at: number, now: number): { n: number; unit: 'days' | 'hours' | 'minutes' } | null {
  const ms = at - now;
  if (ms <= 0) return null;
  if (ms >= 36 * 3_600_000) return { n: Math.round(ms / (24 * 3_600_000)), unit: 'days' };
  if (ms >= 90 * 60_000) return { n: Math.round(ms / 3_600_000), unit: 'hours' };
  return { n: Math.max(1, Math.ceil(ms / 60_000)), unit: 'minutes' };
}

/** The days a night can be set for, from today: each one's local midnight. */
export function nightDays(now: number, count = 7): number[] {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return Array.from({ length: count }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getTime());
}
/** A day (local midnight) and a clock time ("20:00") as one moment. NaN when the time isn't one. */
export function nightMoment(day: number, time: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return NaN;
  const d = new Date(day);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.getTime();
}
/** Far enough ahead (and not too far) for the server to take it. */
export const nightTimeOk = (at: number, now: number) => Number.isFinite(at) && at >= now + NIGHT.minLeadMs && at <= now + NIGHT.maxLeadMs;
