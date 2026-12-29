import { describe, expect, it } from 'vitest';
import {
  botFillWaitMs, CHIP_BOT_FILL_MS, earnsRewards, FRIENDLY_BOT_FILL_MS, SALAS,
} from '../supabase/functions/_shared/table.ts';
import type { Mode } from '../supabase/functions/_shared/domino.ts';

const MODES: Mode[] = ['1v1', '2v2', 'ffa'];

describe('when bots complete a public table', () => {
  it('a free table seats bots after a short wait, even for one person alone', () => {
    expect(FRIENDLY_BOT_FILL_MS).toBe(20_000);
    for (const mode of MODES) {
      expect(botFillWaitMs(mode, 0, 1)).toBe(FRIENDLY_BOT_FILL_MS);
      expect(botFillWaitMs(mode, 0, 2)).toBe(FRIENDLY_BOT_FILL_MS);
    }
  });

  it('with fichas at stake, 1 vs 1 and 2 vs 2 are people only, whoever waits and however long', () => {
    for (const { stake } of SALAS) {
      for (const people of [1, 2, 3]) {
        expect(botFillWaitMs('1v1', stake, people)).toBeNull();
        expect(botFillWaitMs('2v2', stake, people)).toBeNull();
      }
    }
  });

  it('todos contra todos with fichas still needs two people before bots sit down, and waits longer', () => {
    for (const { stake } of SALAS) {
      expect(botFillWaitMs('ffa', stake, 1)).toBeNull();
      expect(botFillWaitMs('ffa', stake, 2)).toBe(CHIP_BOT_FILL_MS);
      expect(botFillWaitMs('ffa', stake, 3)).toBe(CHIP_BOT_FILL_MS);
    }
    expect(CHIP_BOT_FILL_MS).toBeGreaterThan(FRIENDLY_BOT_FILL_MS);
  });

  it('an empty line never gets a table', () => {
    for (const mode of MODES) expect(botFillWaitMs(mode, 0, 0)).toBeNull();
  });
});

describe('what a game earns', () => {
  it('one person against bots at a public table earns nothing', () => {
    expect(earnsRewards('public', 1)).toBe(false);
  });

  it('two or more people at a public table earn as always', () => {
    expect(earnsRewards('public', 2)).toBe(true);
    expect(earnsRewards('public', 4)).toBe(true);
  });

  it('a table someone set up themselves keeps its rewards; a tournament match between people too', () => {
    expect(earnsRewards('custom', 1)).toBe(true);
    expect(earnsRewards('tournament', 2)).toBe(true);
    expect(earnsRewards('tournament', 4)).toBe(true);
  });

  it('a tournament match against house players alone earns nothing either', () => {
    expect(earnsRewards('tournament', 1)).toBe(false);
  });
});
