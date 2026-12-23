// Where an invite I sent stands, as the sender reads it at their table — and when the app
// has to ask the server about invites sent to me.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase', () => ({ api: vi.fn(), supabase: {}, ApiError: class extends Error {}, onlineEnabled: false }));

import { inviteKey, inviteStanding, needsVerdict, type Invite } from '../src/lib/social';

const NOW = Date.parse('2026-12-22T20:00:00.000Z');
const inv = (over: Partial<Pick<Invite, 'status' | 'expires_at'>> & { push?: boolean } = {}) => ({
  status: over.status ?? 'sent',
  expires_at: over.expires_at ?? new Date(NOW + 9 * 60_000).toISOString(),
  details: { kind: 'room', from: 'David', push: over.push } as Invite['details'],
});
const at = (here: boolean, online: boolean) => ({ here, online, now: NOW });

describe('inviteStanding', () => {
  it('sitting at the table beats everything else', () => {
    expect(inviteStanding(inv({ status: 'declined' }), at(true, false))).toBe('here');
    expect(inviteStanding(undefined, at(true, true))).toBe('here');
  });

  it('nothing sent: nothing to say', () => {
    expect(inviteStanding(undefined, at(false, true))).toBeNull();
  });

  it('a friend with the game open has it on screen', () => {
    expect(inviteStanding(inv(), at(false, true))).toBe('waiting');
    expect(inviteStanding(inv({ push: false }), at(false, true))).toBe('waiting');
  });

  it('game closed but notifications on: a notification went out', () => {
    expect(inviteStanding(inv({ push: true }), at(false, false))).toBe('notified');
  });

  it('game closed and no notifications: only a link reaches them', () => {
    expect(inviteStanding(inv({ push: false }), at(false, false))).toBe('unreached');
    // An invite from before the server said so: assume the worst, so the link is offered.
    expect(inviteStanding(inv(), at(false, false))).toBe('unreached');
  });

  it('a no is a no, whether or not they are around', () => {
    expect(inviteStanding(inv({ status: 'declined' }), at(false, true))).toBe('declined');
    expect(inviteStanding(inv({ status: 'declined', push: true }), at(false, false))).toBe('declined');
  });

  it('came and got up again', () => {
    expect(inviteStanding(inv({ status: 'accepted' }), at(false, true))).toBe('left');
  });

  it('ten minutes gone without an answer', () => {
    const old = inv({ expires_at: new Date(NOW - 1000).toISOString(), push: true });
    expect(inviteStanding(old, at(false, true))).toBe('noAnswer');
    expect(inviteStanding(old, at(false, false))).toBe('noAnswer');
  });
});

describe('needsVerdict', () => {
  const a = { id: 'inv-1', created_at: '2026-12-22T19:55:00.000Z' };
  const again = { id: 'inv-1', created_at: '2026-12-22T19:59:00.000Z' };

  it('no invites to me: nothing to ask', () => {
    expect(needsVerdict([], new Map())).toBe(false);
  });

  it('an invite the server has not judged yet is asked about', () => {
    expect(needsVerdict([a], new Map())).toBe(true);
  });

  it('one it said is still open is asked about again (it can close any second)', () => {
    expect(needsVerdict([a], new Map([[inviteKey(a), true]]))).toBe(true);
  });

  it('one it closed is not asked about again', () => {
    expect(needsVerdict([a], new Map([[inviteKey(a), false]]))).toBe(false);
  });

  it('…but the same friend inviting again is a new question', () => {
    expect(needsVerdict([again], new Map([[inviteKey(a), false]]))).toBe(true);
  });
});
