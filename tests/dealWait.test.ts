import { describe, expect, it } from 'vitest';
import { applyMove, arcadeRules, canPlay, forcedMove, newGame, nextHand, playerCount, type GameState, type Rules, type Seat } from '../supabase/functions/_shared/domino.ts';
import { chooseArcadeMove, chooseMove } from '../supabase/functions/_shared/bot.ts';
import { autoAction, autoDelay, freshDeal, publicRules, publicState, TIMING, TURN_SECONDS, type SeatInfo } from '../supabase/functions/_shared/table.ts';
import { THINK } from '../supabase/functions/_shared/house.ts';
import { dealPlan, handUntouched } from '../src/lib/dealFx';

// A bot that opens a freshly dealt hand waits at least TIMING.dealMs, so the table can show the fichas
// being shuffled and dealt. After that each bot takes its own thinking time (tests/house.test.ts).

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const TURN = 15_000;
const human = (seat: Seat): SeatInfo => ({ seat, userId: `u${seat}`, name: `u${seat}`, isBot: false, away: false });
const bot = (seat: Seat): SeatInfo => ({ seat, userId: null, name: 'bot', isBot: true, away: false });
const seatsOf = (g: GameState) => Array.from({ length: playerCount(g.rules.mode) }, (_, i) => i as Seat);
/** Everyone a person, except that `who` are bots. */
const table = (g: GameState, who: Seat[]) => seatsOf(g).map((s) => (who.includes(s) ? bot(s) : human(s)));
const move = (g: GameState, n: number) => applyMove(g, (g.arcade ? chooseArcadeMove : chooseMove)(g, g.turn, rng(n + 1)), rng(n + 5));
const playOut = (g: GameState) => {
  for (let i = 0; i < 300 && !g.handResult; i++) g = move(g, i);
  return g;
};

const MODES: [string, () => Rules, number][] = [
  ['2 vs 2', () => publicRules('2v2'), TURN],
  ['1 vs 1', () => publicRules('1v1'), TURN],
  ['Todos', () => publicRules('ffa'), TURN],
  ['Arcade', () => arcadeRules(), TURN_SECONDS.arcade * 1000],
];

describe('the deal wait', () => {
  it('is longer than the bot delay and shorter than a turn', () => {
    expect(TIMING.dealMs).toBeGreaterThan(TIMING.botMs);
    expect(TIMING.dealMs).toBeLessThan(TURN_SECONDS.public * 1000);
  });

  for (const [name, rules, turnMs] of MODES) {
    describe(name, () => {
      it('a bot that opens the first hand waits for the deal', () => {
        const g = newGame(rng(11), rules());
        expect(freshDeal(g)).toBe(true);
        const seats = table(g, [g.turn]);
        const wait = autoDelay(g, seats, turnMs)!;
        expect(wait).toBeGreaterThanOrEqual(TIMING.dealMs);
        expect(wait).toBeLessThan(turnMs);
        expect(autoAction(g, seats, turnMs, 0, TIMING.botMs)).toBeNull();
        expect(autoAction(g, seats, turnMs, 0, TIMING.dealMs - 1)).toBeNull();
        expect(autoAction(g, seats, turnMs, 0, wait - 1)).toBeNull();
        expect(autoAction(g, seats, turnMs, 0, wait)).toMatchObject({ kind: 'move', strike: false });
      });

      it('a person who opens is not delayed, present or away', () => {
        const g = newGame(rng(12), rules());
        const bots = seatsOf(g).filter((s) => s !== g.turn); // every other seat is a bot
        const seats = table(g, bots);
        expect(autoDelay(g, seats, turnMs)).toBe(turnMs);
        expect(autoAction(g, seats, turnMs, 0, TIMING.dealMs)).toBeNull();
        expect(autoAction(g, seats, turnMs, 0, turnMs)).toMatchObject({ kind: 'move', strike: true });
        const away = seats.map((x) => (x.seat === g.turn ? { ...x, away: true } : x));
        expect(autoDelay(g, away, turnMs)).toBe(TIMING.awayMs);
      });

      it('a bot that opens a later hand waits too; a person does not', () => {
        let g = playOut(newGame(rng(13), rules()));
        for (let seed = 20; g.winner !== null && seed < 40; seed++) g = playOut(newGame(rng(seed), rules()));
        expect(g.winner).toBeNull();
        // Between hands nothing changes: the Listo wait, or right away when nobody is there to wait for.
        expect(autoDelay(g, table(g, []), turnMs)).toBe(TIMING.nextHandMs);
        expect(autoDelay(g, table(g, seatsOf(g)), turnMs)).toBe(TIMING.awayMs);
        const next = nextHand(g, rng(14));
        expect(next.handNo).toBe(g.handNo + 1);
        expect(freshDeal(next)).toBe(true);
        expect(autoDelay(next, table(next, [next.turn]), turnMs)).toBeGreaterThanOrEqual(TIMING.dealMs);
        expect(autoDelay(next, table(next, seatsOf(next).filter((s) => s !== next.turn)), turnMs)).toBe(turnMs);
      });

      it('once a ficha is on the table every bot takes only its own thinking time', () => {
        let g = newGame(rng(15), rules());
        const everyBot = table(g, seatsOf(g));
        for (let i = 0; i < 6 && !g.handResult; i++) {
          g = move(g, i);
          if (g.handResult) break;
          expect(freshDeal(g)).toBe(false);
          const forced = forcedMove(g, g.turn);
          const delay = autoDelay(g, everyBot, turnMs)!;
          if (forced && [TIMING.drawMs, TIMING.autoPassMs].includes(delay)) continue; // a forced draw or pass keeps its own pace
          expect(delay).toBeGreaterThanOrEqual(THINK.minMs);
          expect(delay).toBeLessThanOrEqual(THINK.maxMs);
          expect(delay).toBe(autoDelay(g, everyBot, turnMs)); // asked again, the same answer
        }
      });
    });
  }

  it('the opener can always play, so the wait is never spent on a forced pass', () => {
    for (const [, rules] of MODES) for (let seed = 1; seed <= 25; seed++) {
      const g = newGame(rng(seed), rules());
      expect(canPlay(g, g.turn)).toBe(true);
    }
  });

  it('Arcade keeps the delay saved with the game: the bot opener moves when it runs out', () => {
    const g = newGame(rng(16), arcadeRules());
    const seats = table(g, [g.turn]);
    const stored = autoDelay(g, seats, TURN_SECONDS.arcade * 1000)!;
    expect(stored).toBeGreaterThanOrEqual(TIMING.dealMs);
    expect(autoAction(g, seats, TURN_SECONDS.arcade * 1000, 0, stored - 1, stored)).toBeNull();
    expect(autoAction(g, seats, TURN_SECONDS.arcade * 1000, 0, stored, stored)).toMatchObject({ kind: 'move', strike: false });
  });

  it('a hand thrown in for doubles and dealt again is still a fresh deal', () => {
    const g = newGame(rng(17), publicRules('2v2'));
    const redealt: GameState = { ...g, events: [{ kind: 'redeal', seat: 1, doubles: 5 }] };
    expect(freshDeal(redealt)).toBe(true);
    expect(autoDelay(redealt, table(redealt, [redealt.turn]), TURN)).toBeGreaterThanOrEqual(TIMING.dealMs);
  });

  it('anything a player does ends the fresh deal', () => {
    const g = newGame(rng(18), arcadeRules());
    expect(freshDeal({ ...g, events: [{ kind: 'callPass', seat: 0, target: 1 }] })).toBe(false);
    expect(freshDeal({ ...g, events: [{ kind: 'power', seat: 0, power: 'cambio' as never }] })).toBe(false);
    expect(freshDeal({ ...g, events: [{ kind: 'earn', seat: 0, reason: 'comeback' }] })).toBe(true); // earned by the last hand, not a move
    expect(freshDeal(move(g, 1))).toBe(false);
    expect(freshDeal({ ...g, winner: 0 })).toBe(false);
  });

  it('never applies between hands or after the game', () => {
    const ended = playOut(newGame(rng(19), publicRules('2v2')));
    expect(freshDeal(ended)).toBe(false);
    expect(autoDelay({ ...ended, winner: 0 }, table(ended, seatsOf(ended)), TURN)).toBeNull();
  });

  it('the table uses the same rule, and its animation fits inside the wait', () => {
    const g = newGame(rng(21), publicRules('2v2'));
    expect(handUntouched(publicState(g))).toBe(true);
    expect(handUntouched(publicState(move(g, 1)))).toBe(false);
    expect(dealPlan([7, 7, 7, 7]).total).toBeLessThan(TIMING.dealMs);
    expect(dealPlan([7, 7], 14).total).toBeLessThan(TIMING.dealMs);
  });
});
