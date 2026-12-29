import { describe, expect, it } from 'vitest';
import { applyMove, forcedMove, legalMoves, newGame, nextHand, type GameState, type Seat } from '../supabase/functions/_shared/domino.ts';
import { chooseMove } from '../supabase/functions/_shared/bot.ts';
import {
  chattyOf, hash, momentOf, PLAIN, remark, STYLES, styleOf, tagsHousePlayers, TALK, TASTES, tempoOf, THINK, thinkMs, type Said,
} from '../supabase/functions/_shared/house.ts';
import { autoDelay, publicRules, publicState, type SeatInfo } from '../supabase/functions/_shared/table.ts';
import { bracketSize, filledBracket, fillsWithHouse, givesTrophy, HOUSE_FILL, prizes, prizeTakers, TOURNAMENT } from '../supabase/functions/_shared/tournament.ts';
import { PHRASES } from '../src/quickchat';

// The house's players: characters that take the empty chairs. What each one is like comes from its
// name alone, so the server and every phone agree without sending anything.

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
// Made-up names for the tests (the real cast is data in the database, not in this repository).
const NAMES = ['Manolín', 'Yudelka', 'Felo', 'Doña Nena', 'Moreno27', 'El Mello', 'Leury', 'Cuquito', 'Altagracia', 'Ramoncito',
  'Mayra', 'Juanchi', 'Tatín', 'Anabel', 'Peralta', 'Ñeño', 'Estarlin', 'Berkis', 'Nury', 'Josué', 'Chaguito', 'Glendy', 'Sorangel', 'Manolo'];

describe('a house player is the same character every time', () => {
  it('the same name gives the same number, style, rhythm and talk', () => {
    for (const n of NAMES) {
      expect(hash(n)).toBe(hash(n));
      expect(styleOf(n)).toBe(styleOf(n));
      expect(tempoOf(n)).toBe(tempoOf(n));
      expect(chattyOf(n)).toBe(chattyOf(n));
      expect(STYLES).toContain(styleOf(n));
      expect(tempoOf(n)).toBeGreaterThanOrEqual(0.7);
      expect(tempoOf(n)).toBeLessThan(1.5);
    }
  });

  it('a cast is a mix: several styles, quick and slow hands, quiet ones and talkers', () => {
    expect(new Set(NAMES.map(styleOf)).size).toBeGreaterThanOrEqual(4);
    const tempos = NAMES.map(tempoOf);
    expect(Math.min(...tempos)).toBeLessThan(0.9);
    expect(Math.max(...tempos)).toBeGreaterThan(1.3);
    const talk = NAMES.map(chattyOf);
    expect(talk.filter((t) => t === 0).length).toBeGreaterThan(2);
    expect(talk.filter((t) => t > 0).length).toBeGreaterThan(NAMES.length / 2);
  });
});

describe('thinking time', () => {
  it('stays between the fastest and the slowest a person would be, and inside the turn', () => {
    for (const n of NAMES) for (let options = 1; options <= 8; options++) for (let moment = 0; moment < 60; moment++) {
      const ms = thinkMs(n, options, moment, 15_000);
      expect(ms).toBeGreaterThanOrEqual(THINK.minMs);
      expect(ms).toBeLessThanOrEqual(THINK.maxMs);
      expect(thinkMs(n, options, moment, 15_000)).toBe(ms);
    }
  });

  it('a short turn clock is respected', () => {
    for (const n of NAMES) for (let moment = 0; moment < 80; moment++) {
      expect(thinkMs(n, 6, moment, 6_000)).toBeLessThanOrEqual(6_000 - THINK.marginMs);
      expect(thinkMs(n, 6, moment, 1_000)).toBe(THINK.minMs);
    }
  });

  it('one ficha that fits goes down quicker than a choice, and no two turns take the same', () => {
    const avg = (options: number) => NAMES.reduce((sum, n) => sum + Array.from({ length: 40 }, (_, m) => thinkMs(n, options, m, 15_000)).reduce((a, b) => a + b, 0) / 40, 0) / NAMES.length;
    expect(avg(1)).toBeLessThan(avg(3));
    expect(avg(3)).toBeLessThan(avg(6));
    expect(avg(6)).toBeLessThan(4_500); // a table of three of them still moves
    const turns = Array.from({ length: 30 }, (_, m) => thinkMs('Manolín', 4, m, 15_000));
    expect(new Set(turns).size).toBeGreaterThan(20);
  });

  it('the slow ones are slower than the quick ones', () => {
    const sorted = [...NAMES].sort((a, b) => tempoOf(a) - tempoOf(b));
    const mean = (n: string) => Array.from({ length: 200 }, (_, m) => thinkMs(n, 4, m, 15_000)).reduce((a, b) => a + b, 0) / 200;
    expect(mean(sorted[0])).toBeLessThan(mean(sorted[sorted.length - 1]));
  });

  it('the moment changes with every move of a game', () => {
    let g = newGame(rng(3), publicRules('2v2'));
    const seen = new Set<number>();
    for (let i = 0; i < 400 && g.winner === null; i++) {
      if (g.handResult) { g = nextHand(g, rng(i)); continue; }
      const key = momentOf(g) * 10 + g.turn;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(i)), rng(i + 9));
    }
  });

  it('the table asks the same question twice and gets the same wait (tick works it out again)', () => {
    let g = newGame(rng(5), publicRules('2v2'));
    const seats: SeatInfo[] = [0, 1, 2, 3].map((s) => ({ seat: s as Seat, userId: s === 0 ? 'u0' : null, name: s === 0 ? 'Yo' : NAMES[s], isBot: s !== 0, away: false }));
    for (let i = 0; i < 40 && !g.handResult; i++) {
      expect(autoDelay(g, seats, 15_000)).toBe(autoDelay(structuredClone(g), seats, 15_000));
      g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(i)), rng(i + 1));
    }
  });
});

describe('each one plays its own way', () => {
  const playGame = (taste: (seat: Seat) => (typeof TASTES)[keyof typeof TASTES], seed: number): GameState => {
    let g = newGame(rng(seed), publicRules('2v2'));
    for (let i = 0; i < 4000 && g.winner === null; i++) {
      g = g.handResult ? nextHand(g, rng(seed + i)) : applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(seed * 7 + i), taste(g.turn)), rng(i));
    }
    return g;
  };

  it('every style only ever plays a legal ficha and finishes its games', () => {
    for (const style of STYLES) for (let seed = 1; seed <= 6; seed++) {
      expect(playGame(() => TASTES[style], seed).winner).not.toBeNull();
    }
  });

  it('with the plain taste the choice is the one it always was', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = newGame(rng(seed), publicRules('2v2'));
      expect(chooseMove(g, g.turn, rng(seed))).toEqual(chooseMove(g, g.turn, rng(seed), PLAIN));
    }
  });

  it('the styles really differ: across many positions they do not all pick the same ficha', () => {
    let differ = 0;
    let asked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let g = newGame(rng(seed), publicRules('2v2'));
      for (let i = 0; i < 12 && !g.handResult; i++) {
        if (legalMoves(g, g.turn).length > 1) {
          asked++;
          const picks = new Set(STYLES.map((s) => JSON.stringify(chooseMove(g, g.turn, () => 0.5, TASTES[s]))));
          if (picks.size > 1) differ++;
        }
        g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(seed + i)), rng(i));
      }
    }
    expect(asked).toBeGreaterThan(100);
    expect(differ / asked).toBeGreaterThan(0.2); // measured: 0.29
  });

  it('no style is a pushover: each wins a fair share against the plain bot', () => {
    for (const style of STYLES) {
      let wins = 0;
      const games = 100;
      for (let seed = 1; seed <= games; seed++) if (playGame((seat) => (seat % 2 === 0 ? TASTES[style] : PLAIN), seed).winner === 0) wins++;
      expect(wins / games).toBeGreaterThan(0.3); // measured over 240 games: 0.43 to 0.54
    }
  }, 30_000);
});

describe('table talk', () => {
  const seats = (names: string[], bots: number[]): SeatInfo[] =>
    names.map((name, s) => ({ seat: s as Seat, userId: bots.includes(s) ? null : `u${s}`, name, isBot: bots.includes(s), away: false }));
  /** A talker and a quiet one, found among the names. */
  const talker = NAMES.find((n) => chattyOf(n) === 2)!;
  const quiet = NAMES.find((n) => chattyOf(n) === 0)!;

  it('every phrase is one of the sound buttons', () => {
    const said: Said[] = ['dale', 'capicua', 'tranque', 'nollevas', 'buena', 'tate', 'aymadre', 'pollona'];
    for (const id of said) expect(PHRASES[id]).toBeTruthy();
    for (const id of Object.keys(TALK.chance)) expect(said).toContain(id);
  });

  const playWith = (who: SeatInfo[], games: number) => {
    const out: { id: Said; seat: Seat; delayMs: number }[] = [];
    let moves = 0;
    for (let seed = 1; seed <= games; seed++) {
      let g = newGame(rng(seed), publicRules('2v2'));
      let prev = publicState(g);
      for (let i = 0; i < 4000 && g.winner === null; i++) {
        g = g.handResult ? nextHand(g, rng(seed + i)) : applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(seed * 3 + i)), rng(i));
        const next = publicState(g);
        const r = remark(`game-${seed}`, prev, next, who);
        expect(remark(`game-${seed}`, prev, next, who)).toEqual(r); // every phone agrees
        if (r) out.push(r);
        moves++;
        prev = next;
      }
    }
    return { out, moves };
  };

  it('only house players speak, never a person and never a quiet one', () => {
    const who = seats(['Yo', talker, quiet, talker + '2'], [1, 2, 3]);
    const { out } = playWith(who, 25);
    expect(out.length).toBeGreaterThan(5);
    for (const r of out) {
      expect(who[r.seat].isBot).toBe(true);
      expect(chattyOf(who[r.seat].name)).toBeGreaterThan(0);
      expect(r.delayMs).toBeGreaterThanOrEqual(TALK.delayMs[0]);
      expect(r.delayMs).toBeLessThanOrEqual(TALK.delayMs[1]);
    }
  });

  it('they talk now and then, not at every move', () => {
    // The worst case: three of the most talkative at one table. (A usual table: a phrase every 45 s or so.)
    const { out, moves } = playWith(seats(['Yo', talker, talker + 'a', talker + 'b'], [1, 2, 3]), 25);
    expect(out.length / moves).toBeLessThan(0.16);
    expect(new Set(out.map((r) => r.id)).size).toBeGreaterThanOrEqual(3);
  });

  it('a table of people says nothing', () => {
    expect(playWith(seats(['a', 'b', 'c', 'd'], []), 6).out).toEqual([]);
  });

  it('a capicúa is called by a house player on the winning side', () => {
    const who = seats(['Yo', talker, 'Mi compa', talker + 'x'], [1, 3]);
    let called = 0;
    for (let seed = 1; seed <= 400 && called < 3; seed++) {
      let g = newGame(rng(seed), publicRules('2v2'));
      let prev = publicState(g);
      for (let i = 0; i < 300 && !g.handResult; i++) {
        prev = publicState(g);
        g = applyMove(g, forcedMove(g, g.turn) ?? chooseMove(g, g.turn, rng(seed + i)), rng(i));
      }
      if (!g.handResult?.capicua) continue;
      const r = remark(`c-${seed}`, prev, publicState(g), who);
      if (!r) continue;
      called++;
      expect(r.id).toBe(g.winner !== null && g.scores.some((x) => x === 0) ? 'pollona' : 'capicua');
      expect(r.seat % 2).toBe(g.handResult.side);
    }
    expect(called).toBeGreaterThan(0);
  });
});

describe('where the "bot" tag stays', () => {
  it('only with chips on the line', () => {
    expect(tagsHousePlayers(0)).toBe(false);
    expect(tagsHousePlayers(500)).toBe(true);
  });
});

describe('house players in a tournament', () => {
  const t = (over: Partial<Parameters<typeof fillsWithHouse>[0]> = {}) => ({ buyIn: 0, realPrize: null, official: false, visibility: 'public' as const, ...over });

  it('fill a free tournament anyone can join', () => {
    expect(fillsWithHouse(t())).toBe(true);
    expect(fillsWithHouse(t({ official: true, visibility: 'private' }))).toBe(true);
  });

  it('never one with a buy-in, never one with a real prize, never a private one', () => {
    expect(fillsWithHouse(t({ buyIn: 100 }))).toBe(false);
    expect(fillsWithHouse(t({ official: true, realPrize: 'RD$5,000' }))).toBe(false);
    expect(fillsWithHouse(t({ visibility: 'private' }))).toBe(false);
  });

  it('the bracket is filled to semifinals at least, with no byes', () => {
    expect(HOUSE_FILL.minPeople).toBe(2);
    expect([1, 2, 3, 4, 5, 8, 9, 16].map(filledBracket)).toEqual([4, 4, 4, 4, 8, 8, 16, 16]);
    for (let n = 1; n <= 16; n++) expect(filledBracket(n)).toBeGreaterThanOrEqual(bracketSize(n));
  });

  it('a trophy needs an official tournament or four real people', () => {
    expect(givesTrophy(true, 2)).toBe(true);
    expect(givesTrophy(false, 2)).toBe(false);
    expect(givesTrophy(false, 3)).toBe(false);
    expect(givesTrophy(false, TOURNAMENT.minPlayers)).toBe(true);
    expect(givesTrophy(false, 16)).toBe(true);
  });

  const e = (id: string, players: string[], placement: number | null) => ({ id, players, placement });

  it('with people in first and second place nothing changes', () => {
    const entries = [e('a', ['ana'], 1), e('b', ['beto'], 2), e('c', ['caro'], 3), e('h', [], 3)];
    expect(prizeTakers(entries, 'a', ['b'])).toEqual({ first: ['ana'], second: ['beto'] });
    // A final won without a runner-up (the other side never arrived): the champion takes it all, as before.
    expect(prizeTakers(entries, 'a', [])).toEqual({ first: ['ana'], second: [] });
    // Nobody showed up for the final: the two finalists share it, as before.
    expect(prizeTakers([e('a', ['ana'], 2), e('b', ['beto'], 2)], null, ['a', 'b'])).toEqual({ first: [], second: ['ana', 'beto'] });
  });

  it('a house champion takes nothing: the best-placed person is first', () => {
    const entries = [e('h', [], 1), e('a', ['ana'], 2), e('b', ['beto'], 3), e('h2', [], 3)];
    const takers = prizeTakers(entries, 'h', ['a']);
    expect(takers).toEqual({ first: ['ana'], second: ['beto'] });
    expect(prizes(1000, takers.first, takers.second)).toEqual([{ userId: 'ana', amount: 700 }, { userId: 'beto', amount: 300 }]);
  });

  it('a house runner-up takes nothing: second place passes to the semifinalists who are people', () => {
    const entries = [e('a', ['ana'], 1), e('h', [], 2), e('b', ['beto'], 3), e('c', ['caro'], 3)];
    const takers = prizeTakers(entries, 'a', ['h']);
    expect(takers).toEqual({ first: ['ana'], second: ['beto', 'caro'] });
    expect(prizes(1000, takers.first, takers.second).reduce((n, p) => n + p.amount, 0)).toBe(1000);
  });

  it('a house final: the people knocked out last share first prize, the round before shares second', () => {
    const entries = [e('h1', [], 1), e('h2', [], 2), e('a', ['ana'], 3), e('b', ['beto'], 3), e('c', ['caro'], 5), e('h3', [], 5)];
    expect(prizeTakers(entries, 'h1', ['h2'])).toEqual({ first: ['ana', 'beto'], second: ['caro'] });
  });

  it('a pair with a house partner: the person takes the pair\'s prize', () => {
    const entries = [e('mixed', ['ana'], 1), e('pair', ['beto', 'caro'], 2)];
    const takers = prizeTakers(entries, 'mixed', ['pair']);
    expect(prizes(1000, takers.first, takers.second)).toEqual([
      { userId: 'ana', amount: 700 }, { userId: 'beto', amount: 150 }, { userId: 'caro', amount: 150 },
    ]);
  });

  it('whatever the bracket, the whole pot goes to people and none to the house', () => {
    const entries = [e('h1', [], 1), e('h2', [], 2), e('h3', [], 3), e('a', ['ana'], 3), e('b', ['beto'], 5), e('c', ['caro'], 5)];
    const takers = prizeTakers(entries, 'h1', ['h2']);
    const paid = prizes(999, takers.first, takers.second);
    expect(paid.reduce((n, p) => n + p.amount, 0)).toBe(999);
    expect(paid.every((p) => ['ana', 'beto', 'caro'].includes(p.userId))).toBe(true);
  });
});
