// Invite links, for someone who opens one without being signed in: what the address bar invites to,
// and what the server says is behind it.

/** What the address bar invites to, for someone who isn't signed in yet: a table (…/?sala=ABCD), a tournament (…/?torneo=ABCDE) or a noche de dominó (…/?noche=ABCDEF). */
export type LinkInvite = { kind: 'table'; code: string } | { kind: 'tournament'; code: string } | { kind: 'night'; code: string };
export function linkInvite(search = location.search): LinkInvite | null {
  const q = new URLSearchParams(search);
  const table = q.get('sala')?.trim().toUpperCase();
  if (table && /^[A-Z0-9]{4}$/.test(table)) return { kind: 'table', code: table };
  const tournament = q.get('torneo')?.trim().toUpperCase();
  if (tournament && /^[A-Z0-9]{5}$/.test(tournament)) return { kind: 'tournament', code: tournament };
  const night = q.get('noche')?.trim().toUpperCase();
  if (night && /^[A-Z]{6}$/.test(night)) return { kind: 'night', code: night };
  return null;
}
/** They said no to the invitation: take it off the address so signing in later doesn't seat them there. */
export function dropLinkInvite() {
  const q = new URLSearchParams(location.search);
  q.delete('sala');
  q.delete('torneo');
  q.delete('noche');
  const qs = q.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}`);
}

/** What the server says an invite link leads to (see peekInvite in the game function). */
export interface InvitePeek {
  code: string; host: string | null; mode: string; stake: number; target: number | null; ruleset: string;
  seated: number; seats: number; state: 'open' | 'started' | 'full';
}
