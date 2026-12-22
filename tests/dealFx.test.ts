import { describe, expect, it } from 'vitest';
import { applyMove, newGame, nextHand, type GameState } from '../supabase/functions/_shared/domino.ts';
import { chooseMove } from '../supabase/functions/_shared/bot.ts';
import { publicRules, publicState } from '../supabase/functions/_shared/table.ts';
import { snapshotOf } from '../src/lib/tableFx';
import { DEAL_MAX_MS, dealKey, dealPlan, faceUpTimes, handUntouched, shouldDeal } from '../src/lib/dealFx';

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const fresh = (mode: '2v2' | '1v1' | 'ffa' = '2v2', seed = 7) => newGame(rng(seed), publicRules(mode));
const play = (g: GameState, moves: number) => {
  for (let i = 0; i < moves && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn, rng(i + 1)), rng(i + 3));
  return g;
};
const finishHand = (g: GameState) => {
  for (let i = 0; i < 200 && !g.handResult; i++) g = applyMove(g, chooseMove(g, g.turn, rng(i + 1)), rng(i + 3));
  return g;
};
const finishGame = (g: GameState) => {
  for (let i = 0; i < 60 && g.winner === null; i++) {
    g = finishHand(g);
    if (g.winner === null) g = nextHand(g, rng(i + 11));
  }
  return g;
};

// The shuffle and deal plays only when this screen actually sees a hand begin.
describe('shouldDeal', () => {
  it('plays on the first look at a hand nobody has touched', () => {
    expect(shouldDeal(null, publicState(fresh()), false)).toBe(true);
  });
  it('does not replay a deal this device already showed (reload, reconnect)', () => {
    expect(shouldDeal(null, publicState(fresh()), true)).toBe(false);
  });
  it('does not play when the table is opened mid-hand', () => {
    const mid = publicState(play(fresh(), 5));
    expect(handUntouched(mid)).toBe(false);
    expect(shouldDeal(null, mid, false)).toBe(false);
  });
  it('plays when the next hand is dealt', () => {
    const ended = finishHand(fresh());
    if (ended.winner !== null) throw new Error('fixture: the game ended on the first hand');
    const next = nextHand(ended, rng(3));
    expect(next.handNo).toBe(ended.handNo + 1);
    expect(shouldDeal(snapshotOf(publicState(ended)), publicState(next), false)).toBe(true);
    // …even if this device somehow marked it as seen: the screen watched the hand change.
    expect(shouldDeal(snapshotOf(publicState(ended)), publicState(next), true)).toBe(true);
  });
  it('does not play again for the same untouched hand', () => {
    const v = publicState(fresh());
    expect(shouldDeal(snapshotOf(v), v, true)).toBe(false);
    expect(shouldDeal(snapshotOf(v), v, false)).toBe(false);
  });
  it('stops as soon as a move is on the table', () => {
    const g = fresh();
    const moved = publicState(play(g, 1));
    expect(shouldDeal(snapshotOf(publicState(g)), moved, false)).toBe(false);
  });
  it('ignores an older state that arrives late', () => {
    const g = fresh();
    const later = publicState(play(g, 4));
    // the untouched start of the same hand shows up after four moves were already seen
    expect(shouldDeal(snapshotOf(later), publicState(g), true)).toBe(false);
    // …and the start of an earlier hand after the next one began
    const second = nextHand(finishHand(g), rng(5));
    if (second.winner === null) expect(shouldDeal(snapshotOf(publicState(play(second, 2))), publicState(g), true)).toBe(false);
  });
  it('plays for a new game started on the same screen («jugar otra»)', () => {
    const over = finishGame(fresh());
    expect(over.winner).not.toBeNull();
    expect(shouldDeal(snapshotOf(publicState(over)), publicState(fresh('2v2', 99)), false)).toBe(true);
  });
  it('never plays over a finished hand or a finished game', () => {
    const ended = finishHand(fresh());
    expect(shouldDeal(null, publicState(ended), false)).toBe(false);
    expect(shouldDeal(null, publicState(finishGame(fresh())), false)).toBe(false);
  });
  it('a hand thrown in for too many doubles still counts as untouched', () => {
    const v = publicState(fresh());
    const redealt = { ...v, events: [{ kind: 'redeal' as const, seat: 1 as const, doubles: 5 }] };
    expect(handUntouched(redealt)).toBe(true);
    expect(shouldDeal(null, redealt, false)).toBe(true);
  });
});

describe('dealKey', () => {
  it('is the same for the same deal and different for the next one', () => {
    const g = fresh();
    const names = ['Wilfri', 'Yokasta', 'Robert', 'Kirsy'];
    expect(dealKey(publicState(g), names, g.hands[0])).toBe(dealKey(publicState(g), names, g.hands[0]));
    const next = nextHand(finishHand(g), rng(3));
    expect(dealKey(publicState(next), names, next.hands[0])).not.toBe(dealKey(publicState(g), names, g.hands[0]));
  });
});

describe('dealPlan', () => {
  it('deals one ficha to each player in turn: 2 vs 2 and Todos', () => {
    const plan = dealPlan([7, 7, 7, 7]);
    expect(plan.tiles).toHaveLength(28);
    expect(plan.tiles.slice(0, 5).map((t) => [t.to, t.slot])).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [0, 1]]);
    for (const to of [0, 1, 2, 3]) expect(plan.tiles.filter((t) => t.to === to)).toHaveLength(7);
    expect(plan.tiles.every((t, i, a) => i === 0 || t.at >= a[i - 1].at)).toBe(true);
    expect(plan.tiles[0].at).toBe(plan.shuffleMs);
  });
  it('1 vs 1: fourteen dealt, fourteen slide to the pile afterwards', () => {
    const plan = dealPlan([7, 7], 14);
    expect(plan.tiles.filter((t) => t.to >= 0)).toHaveLength(14);
    const pile = plan.tiles.filter((t) => t.to === -1);
    expect(pile).toHaveLength(14);
    const lastDealt = Math.max(...plan.tiles.filter((t) => t.to >= 0).map((t) => t.at));
    expect(Math.min(...pile.map((t) => t.at))).toBeGreaterThan(lastDealt);
  });
  it('takes about two seconds and never more than the limit', () => {
    for (const [hands, pile] of [[[7, 7, 7, 7], 0], [[7, 7], 14], [[7, 7, 7], 7], [[9, 9, 9, 9], 0], [[14, 14], 28]] as const) {
      const plan = dealPlan(hands, pile);
      expect(plan.total).toBeLessThanOrEqual(DEAL_MAX_MS);
      expect(plan.total).toBeGreaterThan(1500);
      expect(Math.max(...plan.tiles.map((t) => t.at)) + plan.flyMs + plan.faceUpMs).toBe(plan.total);
    }
    expect(dealPlan([7, 7, 7, 7]).total).toBeLessThanOrEqual(2150);
    expect(dealPlan([7, 7], 14).total).toBeLessThanOrEqual(2150);
  });
  it('tells when each of my fichas turns face up, in order', () => {
    const plan = dealPlan([7, 7, 7, 7]);
    const mine = faceUpTimes(plan, 3);
    expect(mine).toHaveLength(7);
    expect(mine.every((t, i, a) => i === 0 || t > a[i - 1])).toBe(true);
    expect(mine[6] + plan.faceUpMs).toBeLessThanOrEqual(plan.total);
  });
  it('copes with an empty table', () => {
    expect(dealPlan([]).tiles).toHaveLength(0);
    expect(dealPlan([0, 0]).total).toBeLessThanOrEqual(DEAL_MAX_MS);
  });
});
