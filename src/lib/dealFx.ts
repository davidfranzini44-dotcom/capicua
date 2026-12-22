// The shuffle-and-deal moment at the start of a hand: when it plays and how long each part takes.
// Pure, like tableFx: it compares the last state the screen showed with the new one, so a reload,
// a reconnect or an older state arriving late never deals again.

import type { GameEvent, Tile } from '../../supabase/functions/_shared/domino.ts';
import type { PublicState } from '../../supabase/functions/_shared/table.ts';
import type { FxSnapshot } from './tableFx';

const touches = (e: GameEvent) => e.kind === 'play' || e.kind === 'pass' || e.kind === 'draw' || e.kind === 'power';

/** A hand that was dealt and nobody has touched: nothing on the table, the game still on. */
export function handUntouched(view: Pick<PublicState, 'winner' | 'handResult' | 'line' | 'events'>): boolean {
  return view.winner === null && view.handResult === null && view.line.length === 0 && !view.events.some(touches);
}

/**
 * Should the shuffle and deal play for this state?
 * `prev`: the last state this screen showed (null: the first look at the table).
 * `seenBefore`: this device already showed this very deal (a reload, a reconnect, coming back to the table).
 */
export function shouldDeal(prev: FxSnapshot | null, view: PublicState, seenBefore: boolean): boolean {
  if (!handUntouched(view)) return false; // mid-hand, hand over or game over: nothing is being dealt
  if (!prev) return !seenBefore; // first look: only a deal this device has not shown yet
  if (view.handNo > prev.handNo) return true; // the next hand
  if (prev.winner !== null) return true; // a new game on the same screen ("jugar otra")
  return false; // the same hand again, or an older state that arrived late
}

/** Names one deal on this device, so showing it again (reload, reconnect) does not replay the animation. */
export function dealKey(view: PublicState, names: readonly string[], myHand: readonly Tile[]): string {
  return [names.join(','), view.handNo, view.scores.join('-'), view.mano, myHand.map((t) => `${t[0]}${t[1]}`).join('.')].join('|');
}

/** One ficha of the deal: who gets it (`to`: place in the dealing order, -1 = the pile), which of theirs, and when it leaves the middle. */
export interface DealTile { to: number; slot: number; at: number }
export interface DealPlan {
  /** Barajando: the fichas swirl in the middle for this long. */
  shuffleMs: number;
  /** How long one ficha takes to reach its player. */
  flyMs: number;
  /** A ficha of mine turns face up this long after it lands. */
  faceUpMs: number;
  /** Gap between two fichas being dealt. */
  stepMs: number;
  tiles: DealTile[];
  /** Everything is over by now. */
  total: number;
}

/** The whole thing never runs longer than this. */
export const DEAL_MAX_MS = 2400;
const SHUFFLE_MS = 760;
const FLY_MS = 320;
const FACE_UP_MS = 160;
/** The fichas left over (1 vs 1) slide to the pile together, just after the last one is dealt. */
const PILE_AFTER_MS = 90;
const PILE_GAP_MS = 8;

/**
 * Timing for a deal: one ficha to each player in turn (`hands`: how many each gets, in dealing order),
 * then whatever is left (`pile`) slides to the pile. The gaps shrink before it could run past DEAL_MAX_MS.
 */
export function dealPlan(hands: readonly number[], pile = 0): DealPlan {
  const dealt = hands.reduce((a, b) => a + Math.max(0, b), 0);
  const pileMs = pile > 0 ? PILE_AFTER_MS + (pile - 1) * PILE_GAP_MS : 0;
  const room = DEAL_MAX_MS - SHUFFLE_MS - FLY_MS - FACE_UP_MS - pileMs;
  const wanted = dealt > 14 ? 30 : 48; // two hands are dealt at a calmer pace than four
  const stepMs = Math.max(0, Math.min(wanted, Math.floor(room / Math.max(1, dealt - 1))));
  const tiles: DealTile[] = [];
  let n = 0;
  for (let round = 0; round < Math.max(0, ...hands); round++) {
    for (let to = 0; to < hands.length; to++) if (hands[to] > round) tiles.push({ to, slot: round, at: SHUFFLE_MS + n++ * stepMs });
  }
  const lastDealt = tiles.length ? tiles[tiles.length - 1].at : SHUFFLE_MS;
  for (let i = 0; i < pile; i++) tiles.push({ to: -1, slot: i, at: lastDealt + PILE_AFTER_MS + i * PILE_GAP_MS });
  const lastAt = tiles.length ? tiles[tiles.length - 1].at : SHUFFLE_MS;
  return { shuffleMs: SHUFFLE_MS, flyMs: FLY_MS, faceUpMs: FACE_UP_MS, stepMs, tiles, total: lastAt + FLY_MS + FACE_UP_MS };
}

/** When each ficha of the player at place `to` shows face up in their rack (ms from the start), by slot. */
export function faceUpTimes(plan: DealPlan, to: number): number[] {
  return plan.tiles.filter((t) => t.to === to).sort((a, b) => a.slot - b.slot).map((t) => t.at + plan.flyMs - 40);
}
