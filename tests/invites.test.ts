// Which invites show on screen. A friend has ONE invite row to me and the server reuses it
// (same id, new created_at) each time they invite me again — answering or dismissing one
// sending must never silence the next.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({ api: vi.fn(), supabase: {}, ApiError: class extends Error {} }));

import { inviteKey, shownInvites, type Invite } from '../src/lib/social';

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const invite = (over: Partial<Invite> = {}): Invite => ({
  id: 'inv-1', from_user: 'fior', to_user: 'me', room_id: 'room-1', tournament_id: null,
  details: { kind: 'room', from: 'Fior', mode: '1v1', stake: 0, code: 'KSNP' } as Invite['details'],
  status: 'sent', created_at: '2026-12-20T23:00:00.000Z', expires_at: inMinutes(10),
  ...over,
});
const none = new Map<string, boolean>();

describe('shownInvites', () => {
  it('shows a fresh invite', () => {
    expect(shownInvites([invite()], new Set(), none)).toHaveLength(1);
  });

  it('an answered or dismissed invite stays down', () => {
    const first = invite();
    expect(shownInvites([first], new Set([inviteKey(first)]), none)).toHaveLength(0);
  });

  it('the same friend inviting again shows, even though the row keeps its id', () => {
    const first = invite();
    const hidden = new Set([inviteKey(first)]); // I accepted the first one and we played
    const again = invite({ room_id: 'room-2', created_at: '2026-12-20T23:25:00.000Z' });
    expect(again.id).toBe(first.id);
    expect(shownInvites([again], hidden, none)).toEqual([again]);
  });

  it('the server\'s word beats the clock: a table that started, filled or closed is not shown', () => {
    const i = invite();
    expect(shownInvites([i], new Set(), new Map([[inviteKey(i), false]]))).toHaveLength(0);
  });

  it('…and a phone whose clock runs ahead still shows an invite the server says is open', () => {
    const i = invite({ expires_at: inMinutes(-3) });
    expect(shownInvites([i], new Set(), none)).toHaveLength(0);
    expect(shownInvites([i], new Set(), new Map([[inviteKey(i), true]]))).toHaveLength(1);
  });

  it('a "closed" verdict on one sending does not carry to the next', () => {
    const first = invite();
    const again = invite({ created_at: '2026-12-20T23:25:00.000Z' });
    expect(shownInvites([again], new Set(), new Map([[inviteKey(first), false]]))).toHaveLength(1);
  });

  it('answered invites are never shown', () => {
    expect(shownInvites([invite({ status: 'accepted' }), invite({ id: 'inv-2', status: 'declined' })], new Set(), none)).toHaveLength(0);
  });
});
