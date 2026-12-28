import { describe, expect, it, vi } from 'vitest';
import { activeServiceWorker, shouldRestorePush } from '../src/lib/push';

const registration = (active: boolean) => ({ active: active ? {} : null }) as unknown as ServiceWorkerRegistration;

describe('push notification setup', () => {
  it('waits for an installing service worker to become active before using push', async () => {
    const installing = registration(false);
    const active = registration(true);
    const register = vi.fn();
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(installing),
      register,
      ready: Promise.resolve(active),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 100)).resolves.toBe(active);
    expect(register).not.toHaveBeenCalled();
  });

  it('registers the worker when missing, then waits for the active registration', async () => {
    const installing = registration(false);
    const active = registration(true);
    const register = vi.fn().mockResolvedValue(installing);
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(undefined),
      register,
      ready: Promise.resolve(active),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 100)).resolves.toBe(active);
    expect(register).toHaveBeenCalledWith('/sw.js');
  });

  it('fails instead of leaving the button busy forever when activation stalls', async () => {
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(registration(false)),
      register: vi.fn(),
      ready: new Promise<ServiceWorkerRegistration>(() => {}),
    } as unknown as Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>;

    await expect(activeServiceWorker(serviceWorker, 10)).rejects.toThrow('push_timeout');
  });
});

// The server's sender (supabase/functions/push/index.ts) runs on Deno. Its Deno-only imports are
// stood in for here, and it is loaded by a path the type-checker doesn't follow.
vi.mock('jsr:@negrel/webpush@0.3', () => ({ Urgency: { High: 'high' }, PushMessageError: class extends Error {} }));
vi.mock('../supabase/functions/game/db.ts', () => ({ db: vi.fn() }));

interface Sender {
  message: (payload: Record<string, unknown>, lang: 'es' | 'en') => { tag: string } | null;
  pushTopic: (tag: string) => string | undefined;
}
const SENDER = '../supabase/functions/push/index.ts';
const sender = async () => (await import(/* @vite-ignore */ SENDER)) as Sender;

describe('push sender: the Topic header', () => {
  /** What a push service accepts as a topic (RFC 8030 §5.4). */
  const TOPIC = /^[A-Za-z0-9_-]{1,32}$/;
  const CHELO = 'b7c1a2d3-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const YULY = 'b7c1a2d3-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
  const tournament = { name: 'Copa del barrio', code: 'COPA1' };
  const payloads: Record<string, unknown>[] = [
    { kind: 'invite', invite: CHELO, details: { kind: 'room', from: 'Yuly', mode: '2v2', stake: 0, code: 'QWER' } },
    { kind: 'invite', invite: CHELO, details: { kind: 'tournament', from: 'Yuly', mode: '2v2', stake: 500, code: 'COPA1', name: 'Copa del barrio' } },
    { kind: 'friend_request', name: 'Papo' },
    { kind: 'friend_accepted', name: 'Papo' },
    { kind: 'direct_message', from: CHELO, name: 'Chelo', body: 'Dale que es pa hoy' },
    { kind: 'match_ready', ...tournament },
    { kind: 'match_last_call', ...tournament },
    { kind: 'checkin_open', ...tournament, minutes: 15 },
    { kind: 'checkin_last', ...tournament, minutes: 3 },
    { kind: 'tournament_soon', ...tournament, minutes: 180 },
    { kind: 'checkin_missed', ...tournament },
    { kind: 'tournament_cancelled', ...tournament },
    { kind: 'prize_won', name: 'Copa del barrio', prize: 'RD$5,000', claim: CHELO },
    { kind: 'friend_table', from: 'Yuly', mode: '2v2', stake: 0, code: 'QWER', ruleset: 'traditional' },
    { kind: 'night_soon', name: 'Noche de dominó', host: 'Yuly', code: 'QWERTY', minutes: 15 },
    { kind: 'night_now', name: 'Noche de dominó', host: 'Yuly', code: 'QWERTY' },
    { kind: 'night_joined', name: 'Papo', night: 'Noche de dominó', code: 'QWERTY' },
    { kind: 'night_cancelled', name: 'Noche de dominó', host: 'Yuly', code: 'QWERTY' },
  ];

  it('a friend opening a table and a noche de dominó lead where they should', async () => {
    const { message } = await sender() as unknown as { message: (p: Record<string, unknown>, lang: 'es' | 'en') => { title: string; body: string; url: string } | null };
    const table = message({ kind: 'friend_table', from: 'Yuly', mode: '2v2', stake: 0, code: 'QWER' }, 'es')!;
    expect(table.title).toBe('Yuly abrió una mesa');
    expect(table.body).toContain('gratis');
    expect(table.url).toBe('/?sala=QWER');
    expect(message({ kind: 'friend_table', from: 'Yuly', mode: '2v2', stake: 500, code: 'QWER' }, 'en')!.body).toContain('500');
    const soon = message({ kind: 'night_soon', name: 'Noche de dominó', host: 'Yuly', code: 'QWERTY', minutes: 15 }, 'es')!;
    expect(soon.title).toContain('15 min');
    expect(soon.url).toBe('/?noche=QWERTY');
    for (const kind of ['night_now', 'night_joined', 'night_cancelled']) {
      expect(message({ kind, name: 'Papo', night: 'Noche', host: 'Yuly', code: 'QWERTY' }, 'en')!.url).toBe('/?noche=QWERTY');
    }
  });

  it('gives every kind of notification a topic a push service accepts', async () => {
    const { message, pushTopic } = await sender();
    for (const payload of payloads) {
      for (const lang of ['es', 'en'] as const) {
        const msg = message(payload, lang);
        expect(msg, String(payload.kind)).not.toBeNull();
        expect(pushTopic(msg!.tag), `${payload.kind}: ${msg!.tag}`).toMatch(TOPIC);
      }
    }
  });

  it('keeps one topic per sender for private messages, while the phone still gets the full tag', async () => {
    const { message, pushTopic } = await sender();
    const tag = message({ kind: 'direct_message', from: CHELO, name: 'Chelo', body: 'hola' }, 'es')!.tag;
    expect(tag).toBe(`message-${CHELO}`);
    expect(tag.length).toBeGreaterThan(32);
    expect(pushTopic(tag)).toHaveLength(32);
    expect(pushTopic(tag)).toBe(pushTopic(`message-${CHELO}`));
    expect(pushTopic(tag)).not.toBe(pushTopic(`message-${YULY}`));
  });

  it('sends short tags as they are, and no topic at all for an empty one', async () => {
    const { pushTopic } = await sender();
    for (const tag of ['invite', 'friends', 'match', 'checkin', 'soon', 'prize']) expect(pushTopic(tag)).toBe(tag);
    expect(pushTopic('')).toBeUndefined();
  });
});

describe('switching a device back on by itself', () => {
  it('permission already given but no subscription (signed out and in again): yes', () => {
    expect(shouldRestorePush('off', 'granted', false)).toBe(true);
  });

  it('never when the player turned notifications off here', () => {
    expect(shouldRestorePush('off', 'granted', true)).toBe(false);
  });

  it('never without the browser\'s permission (asking needs a tap)', () => {
    expect(shouldRestorePush('off', 'default', false)).toBe(false);
    expect(shouldRestorePush('off', 'denied', false)).toBe(false);
    expect(shouldRestorePush('off', undefined, false)).toBe(false);
  });

  it('nothing to do when it is on, blocked, not installed or unsupported', () => {
    for (const state of ['on', 'denied', 'install', 'unsupported'] as const) expect(shouldRestorePush(state, 'granted', false)).toBe(false);
  });
});
