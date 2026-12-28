// The table referee. Every state change in Capicúa goes through here:
// rooms, seats, dealing, moves, bots, chips, and LiveKit voice tokens.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { clientIp } from '../_shared/fairplay.ts';
import { cronTick, forgetDb, handlers, HttpError, peekInvite, peekNight, ready, recordNetwork } from './handlers.ts';
import { connectionLost, resetDb } from './db.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Actions that seat someone: note their network so chip tables keep people at one home apart. */
const NOTES_NETWORK = new Set(['queue_join', 'queue_status', 'join_room', 'create_custom', 'tournament_join']);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/**
 * No request waits longer than this. On Nov 18 three requests hung for 108 s (until the copy was
 * killed) and froze that player's game; now the player gets "busy" and tries again, and this copy
 * drops its database connection in case that's what was stuck.
 */
const DEADLINE_MS = 20_000;
class Deadline extends Error {}
const withDeadline = <T>(work: Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Deadline()), DEADLINE_MS);
    work.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
  });

/** A request got stuck: throw this copy's connection away, and make the next request take a new one. */
function dropConnection() {
  resetDb();
  forgetDb();
}

/** One line per failed or slow request, so the next "it wasn't working" can be traced to an action. */
function logRequest(action: string, status: number, started: number, uid: string, code?: string) {
  const ms = Date.now() - started;
  if (status < 400 && ms < 3000) return;
  console.log(JSON.stringify({ action, status, ms, code, user: uid.slice(0, 8) }));
}

async function userId(req: Request): Promise<string> {
  const auth = req.headers.get('Authorization') ?? '';
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data, error } = await client.auth.getUser(auth.replace(/^Bearer /, ''));
  if (error || !data.user) throw new HttpError(401, 'not_signed_in');
  return data.user.id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // The tournament clock (pg_cron), not a player.
    const hook = req.headers.get('x-cron-hook');
    if (hook) {
      await ready();
      return json(await cronTick(hook));
    }
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? '');
    // The one thing a visitor without an account may ask: what an invite link leads to (a table's, or a noche de dominó's).
    if (action === 'invite_peek' || action === 'night_look') {
      try {
        return json(await withDeadline((async () => { await ready(); return action === 'night_look' ? await peekNight(body) : await peekInvite(body); })()));
      } catch (e) {
        if (e instanceof Deadline) { dropConnection(); return json({ error: 'busy' }, 503); }
        throw e;
      }
    }
    const uid = await userId(req);
    const handler = handlers[action as keyof typeof handlers];
    if (!handler) throw new HttpError(400, 'unknown_action');
    const started = Date.now();
    try {
      const result = await withDeadline((async () => {
        await ready();
        if (NOTES_NETWORK.has(action)) {
          await recordNetwork(uid, clientIp(req.headers)).catch((e) => console.error('recordNetwork', e));
        }
        return await handler(uid, body);
      })());
      logRequest(action, 200, started, uid);
      return json(result);
    } catch (e) {
      if (e instanceof Deadline) {
        dropConnection();
        logRequest(action, 503, started, uid, 'deadline');
        return json({ error: 'busy' }, 503);
      }
      if (e instanceof HttpError) {
        logRequest(action, e.status, started, uid, e.code);
        return json({ error: e.code }, e.status);
      }
      // The connection went away under this request (another request's deadline dropped it, or the
      // pooler closed it): nothing is wrong with what the player asked — "busy, try again".
      if (connectionLost(e)) {
        logRequest(action, 503, started, uid, 'connection_lost');
        return json({ error: 'busy' }, 503);
      }
      console.error(action, e);
      logRequest(action, 500, started, uid, 'server_error');
      return json({ error: 'server_error' }, 500);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status);
    if (connectionLost(e)) return json({ error: 'busy' }, 503);
    console.error(e);
    return json({ error: 'server_error' }, 500);
  }
});
