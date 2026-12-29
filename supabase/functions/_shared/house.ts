// The house's players: what makes each one a character at the table. Everything here comes from
// the player's NAME, so the server and every phone agree without another column or message:
// its rhythm (how long it thinks), how it likes to play, and how much it talks.
//
// Who they are (names, pictures, levels) is data in the database, not in this file.

import { isPollona, sideOf, type GameEvent, type GameState, type Mode, type Seat } from './domino.ts';
import type { PublicState, SeatInfo } from './table.ts';

/** What a chair holds when a house player sits in it. */
export interface HousePlayer { name: string; avatar: string | null; level: number }

/** FNV-1a: a small, stable number from a text (the same on the server and on every phone). */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
/** 0 ≤ x < 1, from a text. */
export const unit = (text: string) => hash(text) / 0x1_0000_0000;

// ---------- how each one plays ----------

/**
 * pesado: gets rid of the heavy fichas first · trancador: plays to shut the rival out ·
 * companero: looks after the partner · suelto: plays what comes, not always the best ·
 * doblero: gets the doubles out early.
 */
export type Style = 'pesado' | 'trancador' | 'companero' | 'suelto' | 'doblero';
export const STYLES: Style[] = ['pesado', 'trancador', 'companero', 'suelto', 'doblero'];
export const styleOf = (name: string): Style => STYLES[hash(`estilo|${name}`) % STYLES.length];

/** The weights the bot's choice is made with (see bot.ts). The plain bot is `PLAIN`. */
export interface Taste { pips: number; double: number; follow: number; shutNext: number; shutRival: number; shutPartner: number; whim: number }
export const PLAIN: Taste = { pips: 1, double: 6, follow: 2.5, shutNext: 12, shutRival: 4, shutPartner: 8, whim: 1.5 };
export const TASTES: Record<Style, Taste> = {
  pesado: { ...PLAIN, pips: 1.6, follow: 2.2 },
  trancador: { ...PLAIN, pips: 0.5, shutNext: 20, shutRival: 8 },
  companero: { ...PLAIN, shutPartner: 16, follow: 4 },
  suelto: { ...PLAIN, whim: 6 },
  doblero: { ...PLAIN, double: 16, pips: 0.8 },
};

// ---------- how long each one thinks ----------

export const THINK = {
  /** Never quicker than this, never slower than `maxMs` (and always well inside the turn's own clock). */
  minMs: 900,
  maxMs: 6500,
  /** One ficha that fits: it goes down without much thought. */
  onlyMoveMs: 1150,
  /** Something to choose: this, plus a little more for every option (up to six). */
  baseMs: 1500,
  perOptionMs: 240,
  /** Now and then a player stops to count the table. */
  pauseMs: 2200,
  pauseOneIn: 9,
  /** Left of the turn's clock, whatever the rhythm. */
  marginMs: 2500,
};

/** A player's own rhythm: 0.7 (quick hands) … 1.5 (takes their time). The same every game. */
export const tempoOf = (name: string) => 0.7 + unit(`ritmo|${name}`) * 0.8;

/**
 * How long this house player takes over this move. `options`: fichas it could play; `moment`: any
 * number that changes with every move of the game (so no two turns take the same), yet is the same
 * whenever the same position is asked about again.
 */
export function thinkMs(name: string, options: number, moment: number, turnMs: number): number {
  const roll = unit(`${name}|${moment}`);
  let ms = options <= 1 ? THINK.onlyMoveMs : THINK.baseMs + Math.min(options, 6) * THINK.perOptionMs;
  ms *= tempoOf(name) * (0.75 + roll * 0.6);
  if (options > 1 && hash(`pausa|${name}|${moment}`) % THINK.pauseOneIn === 0) ms += THINK.pauseMs;
  const ceiling = Math.max(THINK.minMs, Math.min(THINK.maxMs, turnMs - THINK.marginMs));
  return Math.round(Math.min(ceiling, Math.max(THINK.minMs, ms)));
}

/** A number that changes with every move of a game: fichas on the table, in hands and in the pile. */
export const momentOf = (s: Pick<GameState, 'line' | 'hands' | 'boneyard' | 'handNo' | 'passesSinceLastPlay'>) =>
  s.handNo * 1009 + s.line.length * 31 + s.hands.reduce((n, h) => n + h.length, 0) * 7 + s.boneyard.length * 3 + s.passesSinceLastPlay;

// ---------- table talk ----------

/** The sound buttons a house player may press (ids from src/quickchat.ts). */
export type Said = 'dale' | 'capicua' | 'tranque' | 'nollevas' | 'buena' | 'tate' | 'aymadre' | 'pollona';

/** 0 = never says a word · 1 = now and then · 2 = talks. About a third of them are quiet. */
export const chattyOf = (name: string): 0 | 1 | 2 => {
  const x = hash(`habla|${name}`) % 20;
  return x < 7 ? 0 : x < 16 ? 1 : 2;
};

export const TALK = {
  /** Out of 100: how often a "now and then" player speaks up when it has something to say; a talker doubles it. */
  chance: { capicua: 80, pollona: 70, tranque: 45, nollevas: 22, buena: 28, aymadre: 26, tate: 14 },
  /** The bubble shows this long after the move it is about (a person takes a moment to react). */
  delayMs: [500, 1500] as const,
};

export interface Remark { seat: Seat; id: Said; delayMs: number }

/**
 * What a house player says about what just happened, if anything. Decided from the game itself
 * (`key`: the game's id; the position before and after), so every phone at the table shows the
 * same bubble at the same moment and nothing has to be sent. At most one remark per move.
 */
export function remark(key: string, prev: PublicState | null, next: PublicState, seats: SeatInfo[]): Remark | null {
  const mode = next.rules.mode as Mode;
  const bots = seats.filter((s) => s.isBot && chattyOf(s.name) > 0);
  if (!bots.length) return null;
  const sameHand = !!prev && prev.handNo === next.handNo && prev.events.length <= next.events.length;
  const fresh: GameEvent[] = sameHand ? next.events.slice(prev!.events.length) : prev ? next.events : [];
  const moment = next.handNo * 1000 + next.events.length;
  const side = (seat: number) => sideOf(mode, seat);
  const says = (seat: Seat, id: Said): Remark | null => {
    const who = bots.find((b) => b.seat === seat);
    if (!who) return null;
    const chance = TALK.chance[id as keyof typeof TALK.chance] * chattyOf(who.name);
    if (hash(`${key}|${moment}|${seat}|${id}`) % 100 >= chance) return null;
    const [lo, hi] = TALK.delayMs;
    return { seat, id, delayMs: Math.round(lo + unit(`${key}|${moment}|espera`) * (hi - lo)) };
  };
  const firstOf = (candidates: (Remark | null)[]) => candidates.find((r): r is Remark => !!r) ?? null;

  // The hand just ended.
  const result = next.handResult;
  if (result && !(sameHand && prev!.handResult)) {
    const winners = bots.filter((b) => side(b.seat) === result.side).map((b) => b.seat);
    const losers = bots.filter((b) => side(b.seat) !== result.side).map((b) => b.seat);
    if (next.winner !== null && isPollona(next)) return firstOf(winners.map((s) => says(s, 'pollona')));
    if (result.capicua) return firstOf([says(result.winnerSeat, 'capicua'), ...winners.map((s) => says(s, 'capicua'))]);
    if (result.kind === 'tranque') return firstOf([...winners.map((s) => says(s, 'tranque')), ...losers.map((s) => says(s, 'aymadre'))]);
    // The partner went out: "¡Buena, compai!".
    return firstOf(winners.filter((s) => s !== result.winnerSeat).map((s) => says(s, 'buena')));
  }

  // Somebody had nothing to play.
  const pass = [...fresh].reverse().find((e): e is Extract<GameEvent, { kind: 'pass' }> => e.kind === 'pass');
  if (pass) {
    const passer = pass.seat;
    const rivals = bots.filter((b) => side(b.seat) !== side(passer)).map((b) => b.seat);
    return firstOf([
      // The one who left them without a ficha asks first.
      ...(next.lastPlayer !== null && rivals.includes(next.lastPlayer) ? [says(next.lastPlayer, 'nollevas')] : []),
      says(passer, 'aymadre'),
      ...rivals.map((s) => says(s, 'tate')),
    ]);
  }
  return null;
}

// ---------- who gets a house player ----------

/** At a table with chips on the line a house player still wears its "bot" tag: nobody bets against a stranger who isn't one. */
export const tagsHousePlayers = (stake: number) => stake > 0;
