// Sitting down and getting up, as the app does it: being left over at another table is never a
// dead end, a game in progress is only given up on a clear yes, and "leave" is tried twice.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { action: string; body: Record<string, unknown> }[] = [];
let answer: (action: string, body: Record<string, unknown>) => unknown = () => ({ ok: true });

vi.mock('../src/lib/supabase', () => {
  class ApiError extends Error {
    code: string;
    constructor(code: string) { super(code); this.code = code; }
  }
  return {
    ApiError,
    api: async (action: string, body: Record<string, unknown> = {}) => {
      calls.push({ action, body });
      const r = answer(action, body);
      if (r instanceof Error) throw r;
      return r;
    },
  };
});

import { ApiError } from '../src/lib/supabase';
import { leaveTable, plainSeat, seatWith, type InGameChoice } from '../src/lib/seating';

beforeEach(() => {
  calls.length = 0;
  answer = () => ({ ok: true });
});

describe('seat', () => {
  const inGameUnlessForced = (_a: string, body: Record<string, unknown>) =>
    body.switchTable === true ? { roomId: 'new' } : new ApiError('in_game');

  it('moves from a waiting table without asking', async () => {
    answer = () => ({ roomId: 'r2' });
    const ask = vi.fn<() => Promise<InGameChoice>>();
    const seat = seatWith(ask, vi.fn());
    expect(await seat('join_room', { code: 'KSNP' })).toEqual({ roomId: 'r2' });
    expect(calls).toEqual([{ action: 'join_room', body: { code: 'KSNP', switchTable: 'lobby' } }]);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks when a game is in progress, and gives it up only on "forfeit"', async () => {
    answer = inGameUnlessForced;
    const seat = seatWith(async () => 'forfeit', vi.fn());
    expect(await seat('create_custom', { settings: { mode: '2v2' }, invite: 'f1' })).toEqual({ roomId: 'new' });
    expect(calls.map((c) => c.body.switchTable)).toEqual(['lobby', true]);
    // The invite and the settings travel with the second try too.
    expect(calls[1].body).toMatchObject({ settings: { mode: '2v2' }, invite: 'f1' });
  });

  it('"back to my game" opens the game and seats nowhere', async () => {
    answer = inGameUnlessForced;
    const goBack = vi.fn();
    const seat = seatWith(async () => 'back', goBack);
    expect(await seat('queue_join', { stake: 0, mode: '1v1' })).toBeNull();
    expect(goBack).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(1);
  });

  it('"cancel" does nothing at all', async () => {
    answer = inGameUnlessForced;
    const goBack = vi.fn();
    const seat = seatWith(async () => 'cancel', goBack);
    expect(await seat('queue_join', { stake: 0, mode: '1v1' })).toBeNull();
    expect(goBack).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it('passes every other error to the caller untouched', async () => {
    answer = () => new ApiError('room_full');
    const ask = vi.fn<() => Promise<InGameChoice>>();
    await expect(seatWith(ask, vi.fn())('join_room', { roomId: 'r1' })).rejects.toMatchObject({ code: 'room_full' });
    expect(ask).not.toHaveBeenCalled();
  });

  it('with nobody to ask, a game in progress is an error (never a silent forfeit)', async () => {
    answer = inGameUnlessForced;
    await expect(plainSeat('create_custom', {})).rejects.toMatchObject({ code: 'in_game' });
    expect(calls.map((c) => c.body.switchTable)).toEqual(['lobby']);
  });
});

describe('leaveTable', () => {
  it('leaves on the first try', async () => {
    expect(await leaveTable('r1')).toBe(true);
    expect(calls).toEqual([{ action: 'leave_room', body: { roomId: 'r1' } }]);
  });

  it('sends forfeit only when asked', async () => {
    await leaveTable('r1', true);
    expect(calls[0].body).toEqual({ roomId: 'r1', forfeit: true });
  });

  it('a table that is already gone counts as left', async () => {
    answer = () => new ApiError('room_not_found');
    expect(await leaveTable('r1')).toBe(true);
    answer = () => new ApiError('not_in_room');
    expect(await leaveTable('r1')).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('tries again when the first request is lost', async () => {
    let n = 0;
    answer = () => (++n === 1 ? new ApiError('network') : { ok: true });
    expect(await leaveTable('r1')).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('says so when the server never heard it', async () => {
    answer = () => new ApiError('network');
    expect(await leaveTable('r1')).toBe(false);
    expect(calls).toHaveLength(2);
  });
});
