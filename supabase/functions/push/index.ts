// Web Push sender. The database calls this (pg_net, see migration
// 20261001000200_push) when something should buzz a player's phone: a table
// invite, a friend request or answer, a tournament match that's ready. It
// writes the message in each device's language and sends it; subscriptions
// the push service says are gone get removed.
//
// GET (or ?action=init) returns the public key browsers subscribe with,
// creating the app's key pair the first time. POST only works with the
// secret the database sends.

import * as webpush from 'jsr:@negrel/webpush@0.3';
import type postgres from 'npm:postgres@3.4.5';
import { db } from '../game/db.ts';

const SITE = 'https://capicua.fun';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let server: Promise<webpush.ApplicationServer> | null = null;

/** The app's push identity: made once, kept in app_secrets, shared by every copy of this function. */
function appServer(sql: postgres.Sql) {
  server ??= (async () => {
    let [row] = await sql`select value from app_secrets where key = ${'vapid_keys'}`;
    if (!row) {
      const fresh = await webpush.generateVapidKeys({ extractable: true });
      const probe = await webpush.ApplicationServer.new({ contactInformation: SITE, vapidKeys: fresh });
      const jwk = JSON.stringify(await webpush.exportVapidKeys(fresh));
      const pub = b64url(await probe.getVapidPublicKeyRaw());
      // Another copy may be doing the same right now: the first one in wins, everyone re-reads.
      await sql`insert into app_secrets (key, value) values ('vapid_keys', ${jwk}), ('vapid_public', ${pub}) on conflict (key) do nothing`;
      [row] = await sql`select value from app_secrets where key = ${'vapid_keys'}`;
    }
    const vapidKeys = await webpush.importVapidKeys(JSON.parse(row.value), { extractable: false });
    return await webpush.ApplicationServer.new({ contactInformation: SITE, vapidKeys });
  })().catch((e) => {
    server = null;
    throw e;
  });
  return server;
}

type Payload =
  | { kind: 'invite'; invite: string; details: { kind: 'room' | 'tournament'; from: string; mode: string; stake: number; code: string; name?: string } }
  | { kind: 'direct_message'; from: string; name: string; body: string }
  | { kind: 'friend_request' | 'friend_accepted'; name: string }
  | { kind: 'match_ready' | 'match_last_call' | 'checkin_missed' | 'tournament_cancelled'; name: string; code: string }
  | { kind: 'checkin_open' | 'checkin_last' | 'tournament_soon'; name: string; code: string; minutes: number }
  | { kind: 'prize_won'; name: string; prize: string; claim: string }
  | { kind: 'friend_table'; from: string; mode: string; stake: number; code: string; ruleset?: string }
  | { kind: 'night_soon'; name: string; host: string; code: string; minutes: number }
  | { kind: 'night_now' | 'night_cancelled'; name: string; host: string; code: string }
  | { kind: 'night_joined'; name: string; night: string; code: string };

interface Message { title: string; body: string; url: string; tag: string; ttl: number }

/**
 * The `Topic` header for a notification's tag: with it, a push service swaps a notification it hasn't
 * delivered yet for a newer one of the same kind. It may hold at most 32 characters from A-Z a-z 0-9
 * - _ (RFC 8030 §5.4; Apple documents a 400 BadWebPushTopic for anything else), and a private message's
 * tag is `message-<sender id>`: 44. A longer tag keeps its first letter and the end of the id, so it
 * is still one topic per sender. The phone keeps getting the full tag.
 */
export function pushTopic(tag: string): string | undefined {
  const safe = tag.replace(/[^A-Za-z0-9_-]/g, '');
  if (safe.length <= 32) return safe || undefined;
  const compact = safe.replace(/[-_]/g, '');
  return compact.length <= 32 ? compact : compact[0] + compact.slice(-31);
}

const MODES: Record<string, { es: string; en: string }> = {
  '1v1': { es: '1 vs 1', en: '1 vs 1' },
  '2v2': { es: '2 vs 2', en: '2 vs 2' },
  ffa: { es: 'Todos contra todos', en: 'Free-for-all' },
};

/** What the notification says, in the device's language. */
export function message(p: Payload, lang: 'es' | 'en'): Message | null {
  const es = lang === 'es';
  switch (p.kind) {
    case 'invite': {
      const d = p.details;
      const mode = MODES[d.mode]?.[lang] ?? d.mode;
      const stake = d.stake ? `🪙 ${d.stake.toLocaleString('en-US')}` : es ? 'gratis' : 'free';
      if (d.kind === 'tournament') {
        return {
          title: es ? `${d.from} te invita a su torneo` : `${d.from} invites you to their tournament`,
          body: `🏆 ${d.name ?? ''} · ${mode} · ${stake}`,
          url: `/?torneo=${encodeURIComponent(d.code)}`, tag: 'invite', ttl: 600,
        };
      }
      return {
        title: es ? `${d.from} te invita a jugar` : `${d.from} invites you to play`,
        body: `${mode} · ${stake} · ${es ? 'Toca para unirte' : 'Tap to join'}`,
        url: `/?invitacion=${encodeURIComponent(p.invite)}`, tag: 'invite', ttl: 600,
      };
    }
    case 'friend_request':
      return {
        title: es ? `${p.name} quiere ser tu amigo` : `${p.name} wants to be your friend`,
        body: es ? 'Acéptalo en Mesas → Mis amigos' : 'Accept in Tables → My friends',
        url: '/?tab=tables', tag: 'friends', ttl: 86_400,
      };
    case 'friend_accepted':
      return {
        title: es ? `${p.name} aceptó tu solicitud` : `${p.name} accepted your request`,
        body: es ? 'Ya se pueden invitar a jugar' : 'You can invite each other to play now',
        url: '/?tab=tables', tag: 'friends', ttl: 86_400,
      };
    case 'direct_message':
      return {
        title: `💬 ${p.name}`,
        body: p.body,
        url: `/?tab=inbox&chat=${encodeURIComponent(p.from)}`, tag: `message-${p.from}`, ttl: 86_400,
      };
    case 'match_ready':
      return {
        title: es ? '🏆 ¡Tu partida del torneo está lista!' : '🏆 Your tournament match is ready!',
        body: es ? `${p.name}: tienes 3 minutos para darle a Listo` : `${p.name}: you have 3 minutes to press Ready`,
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'match', ttl: 180,
      };
    case 'match_last_call':
      return {
        title: es ? '⏰ ¡Te queda 1 minuto!' : '⏰ 1 minute left!',
        body: es ? `${p.name}: dale a Listo o pierdes la partida` : `${p.name}: press Ready or you lose the match`,
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'match', ttl: 60,
      };
    case 'checkin_open':
      return {
        title: es ? `🏆 ${p.name} empieza en ${p.minutes} min` : `🏆 ${p.name} starts in ${p.minutes} min`,
        body: es ? 'Haz check-in para confirmar que vas a jugar. Si no, sales del torneo.' : "Check in to confirm you're playing, or you'll be taken off the list.",
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'checkin', ttl: 900,
      };
    case 'checkin_last':
      return {
        title: es ? '⏰ Últimos minutos para el check-in' : '⏰ Last minutes to check in',
        body: es ? `${p.name} empieza en ${p.minutes} min. Toca para confirmar que estás.` : `${p.name} starts in ${p.minutes} min. Tap to confirm you're in.`,
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'checkin', ttl: 180,
      };
    case 'prize_won':
      // A real prize (official tournament): claim it with an ID check within 30 days.
      return {
        title: es ? '🎁 ¡Ganaste un premio real!' : '🎁 You won a real prize!',
        body: es ? `${p.prize} en «${p.name}». Reclámalo en Capicúa: tienes 30 días.` : `${p.prize} in “${p.name}”. Claim it in Capicúa within 30 days.`,
        url: `/?premio=${encodeURIComponent(p.claim)}`, tag: 'prize', ttl: 86_400,
      };
    case 'tournament_soon': {
      // A few hours before the start, to everyone signed up (migration 20261017000000).
      const h = Math.round(p.minutes / 60);
      const left = p.minutes >= 90 ? (es ? `${h} horas` : `${h} hours`) : `${p.minutes} min`;
      return {
        title: es ? `🏆 ${p.name} empieza en ${left}` : `🏆 ${p.name} starts in ${left}`,
        body: es ? 'Estás inscrito. El check-in abre 15 minutos antes: entra y dale a «Estoy aquí».'
          : 'You’re signed up. Check-in opens 15 minutes before: come in and tap “I’m here”.',
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'soon', ttl: 3600,
      };
    }
    case 'checkin_missed':
      return {
        title: es ? `No hiciste check-in en ${p.name}` : `You didn't check in to ${p.name}`,
        body: es ? 'El torneo empezó sin ti. Te devolvimos la entrada.' : 'It started without you. Your buy-in is back.',
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'checkin', ttl: 3600,
      };
    case 'friend_table': {
      // A friend opened a private table and let their friends know (rare: see announceTable in the game function).
      const mode = p.ruleset === 'arcade' ? '⚡ Arcade' : MODES[p.mode]?.[lang] ?? p.mode;
      const stake = p.stake ? `🪙 ${p.stake.toLocaleString('en-US')}` : es ? 'gratis' : 'free';
      return {
        title: es ? `${p.from} abrió una mesa` : `${p.from} opened a table`,
        body: `${mode} · ${stake} · ${es ? 'Toca para sentarte' : 'Tap to sit down'}`,
        url: `/?sala=${encodeURIComponent(p.code)}`, tag: 'friend-table', ttl: 900,
      };
    }
    case 'night_soon':
      return {
        title: es ? `🌙 ${p.name} empieza en ${p.minutes} min` : `🌙 ${p.name} starts in ${p.minutes} min`,
        body: es ? `La noche de dominó de ${p.host}. Toca para entrar a la mesa.` : `${p.host}'s dominó night. Tap to walk in.`,
        url: `/?noche=${encodeURIComponent(p.code)}`, tag: 'night', ttl: 900,
      };
    case 'night_now':
      return {
        title: es ? `🌙 ¡Ya es la hora! ${p.name}` : `🌙 It's time! ${p.name}`,
        body: es ? `La mesa de ${p.host} te espera. Toca para sentarte.` : `${p.host}'s table is waiting. Tap to sit down.`,
        url: `/?noche=${encodeURIComponent(p.code)}`, tag: 'night', ttl: 1800,
      };
    case 'night_joined':
      return {
        title: es ? `${p.name} se apuntó` : `${p.name} is in`,
        body: es ? `Viene a «${p.night}».` : `Coming to “${p.night}”.`,
        url: `/?noche=${encodeURIComponent(p.code)}`, tag: 'night-answer', ttl: 3600,
      };
    case 'night_cancelled':
      return {
        title: es ? `${p.name} se canceló` : `${p.name} was called off`,
        body: es ? `${p.host} canceló la noche de dominó.` : `${p.host} called off the dominó night.`,
        url: `/?noche=${encodeURIComponent(p.code)}`, tag: 'night', ttl: 3600,
      };
    case 'tournament_cancelled':
      return {
        title: es ? `${p.name} se canceló` : `${p.name} was called off`,
        body: es ? 'No llegó suficiente gente a tiempo. Te devolvimos la entrada.' : "Not enough people checked in. Your buy-in is back.",
        url: `/?torneo=${encodeURIComponent(p.code)}`, tag: 'checkin', ttl: 3600,
      };
    default:
      return null;
  }
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sql = await db();
    if (req.method === 'GET' || new URL(req.url).searchParams.get('action') === 'init') {
      await appServer(sql);
      const [row] = await sql`select value from app_secrets where key = ${'vapid_public'}`;
      return json({ publicKey: row?.value ?? null });
    }

    const [hook] = await sql`select value from app_secrets where key = ${'push_hook'}`;
    if (!hook || req.headers.get('x-push-hook') !== hook.value) return json({ error: 'forbidden' }, 403);
    const { user, payload } = (await req.json()) as { user: string; payload: Payload };
    const devices = await sql<{ endpoint: string; p256dh: string; auth: string; lang: 'es' | 'en' }[]>`
      select endpoint, p256dh, auth, lang from push_subscriptions where user_id = ${user}`;
    if (!devices.length) return json({ sent: 0 });

    const app = await appServer(sql);
    let sent = 0;
    await Promise.all(devices.map(async (d) => {
      const msg = message(payload, d.lang);
      if (!msg) return;
      try {
        await app.subscribe({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } })
          .pushTextMessage(JSON.stringify({ ...msg, icon: '/icons/icon-192.png' }), { ttl: msg.ttl, urgency: webpush.Urgency.High, topic: pushTopic(msg.tag) });
        sent++;
      } catch (e) {
        const status = e instanceof webpush.PushMessageError ? e.response.status : 0;
        if (status === 404 || status === 410) await sql`delete from push_subscriptions where endpoint = ${d.endpoint}`;
        else console.error('push failed', status || (e as Error).message);
      }
    }));
    return json({ sent });
  } catch (e) {
    console.error(e);
    return json({ error: 'server_error' }, 500);
  }
}

if (import.meta.main) Deno.serve(handle);
