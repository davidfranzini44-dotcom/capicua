// Sitting down somewhere: every "create a table / join a table / find a game" button goes
// through `seat`, so being left over at another table is never a dead end.
//
//   · waiting at another table (a lobby, a finished game) → the server just moves me;
//   · in the middle of a game → the app asks first (go back to it, or give it up);
//   · anything else is a real error for the caller to show.
import { createContext, useContext } from 'react';
import type { Mode, Ruleset } from '../../supabase/functions/_shared/domino.ts';
import { api, ApiError } from './supabase';

/** Runs a seating action. `null` = the player backed out (or went back to their game): do nothing. */
export type Seat = <T>(action: 'create_custom' | 'join_room' | 'queue_join' | 'night_open', body?: Record<string, unknown>) => Promise<T | null>;

/** Without anyone to ask (design previews, tests): move from a waiting table, fail on a game in progress. */
export const plainSeat: Seat = (action, body = {}) => api(action, { ...body, switchTable: 'lobby' });

export const SeatContext = createContext<Seat>(plainSeat);
export const useSeat = () => useContext(SeatContext);

/** What the player answered when told "you're in the middle of a game". */
export type InGameChoice = 'forfeit' | 'back' | 'cancel';

/** `seat` with a way to ask: `ask` shows the question, `goBack` opens the game they're in. */
export function seatWith(ask: () => Promise<InGameChoice>, goBack: () => void | Promise<void>): Seat {
  return async (action, body = {}) => {
    try {
      return await api(action, { ...body, switchTable: 'lobby' });
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'in_game') throw e;
      const choice = await ask();
      if (choice === 'forfeit') return await api(action, { ...body, switchTable: true });
      if (choice === 'back') await goBack();
      return null;
    }
  };
}

/** The table I'm still sitting at (from `my_table`), for the card on the main screen. */
export interface MyTable {
  roomId: string;
  code: string;
  kind: 'public' | 'custom' | 'tournament';
  mode: Mode;
  phase: 'lobby' | 'ready' | 'countdown' | 'playing';
  stake: number;
  ruleset: Ruleset;
  /** Other people (not bots) sitting there. */
  others: number;
}

export const loadMyTable = () => api<{ table: MyTable | null }>('my_table').then((r) => r.table);

/**
 * Get up from a table. The request is tried twice (a phone coming back from sleep often
 * drops the first one); `false` means the server never heard it — the player is still seated.
 */
export async function leaveTable(roomId: string, forfeit = false): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await api('leave_room', { roomId, ...(forfeit ? { forfeit: true } : {}) });
      return true;
    } catch (e) {
      // Not there anymore: that's what leaving wanted.
      if (e instanceof ApiError && ['room_not_found', 'not_in_room'].includes(e.code)) return true;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
    }
  }
  return false;
}
