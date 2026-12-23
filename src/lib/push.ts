// Push notifications on this device: invites, friend requests, "your
// tournament match is ready". The browser holds the subscription; the server
// keeps it per player (push_subscribe) and sends through the `push` function.
import { useCallback, useEffect, useState } from 'react';
import { onlineEnabled, supabase } from './supabase';

/**
 * on / off: this device can get notifications and they're on or off.
 * denied: the player blocked them in the browser (only the browser settings can undo it).
 * install: iPhone/iPad in Safari — notifications only work once Capicúa is on the home screen.
 * unsupported: this browser can't do push at all.
 */
export type PushState = 'on' | 'off' | 'denied' | 'install' | 'unsupported';
export type PushIssue = 'dismissed' | 'failed' | null;

const PUSH_SETUP_TIMEOUT_MS = 20_000;
const PUSH_PERMISSION_TIMEOUT_MS = 30_000;

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function supported(): PushState | null {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return null;
  return isIos() && !standalone() ? 'install' : 'unsupported';
}

function within<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error('push_timeout')), ms); }),
  ]).finally(() => clearTimeout(timer!));
}

/** A newly registered worker is not immediately active; PushManager needs the active one. */
export async function activeServiceWorker(
  serviceWorker: Pick<ServiceWorkerContainer, 'getRegistration' | 'register' | 'ready'>,
  timeoutMs = PUSH_SETUP_TIMEOUT_MS,
) {
  const current = await within(serviceWorker.getRegistration(), timeoutMs);
  if (current?.active) return current;
  if (!current) await within(serviceWorker.register('/sw.js'), timeoutMs);
  return await within(serviceWorker.ready, timeoutMs);
}

async function registration() {
  return await activeServiceWorker(navigator.serviceWorker);
}

const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

async function publicKey(): Promise<string> {
  try {
    const { data } = await within(supabase.rpc('push_public_key'), PUSH_SETUP_TIMEOUT_MS);
    if (data) return data as string;
  } catch { /* The public init endpoint is the fallback. */ }
  // First device ever: the push function makes the app's keys.
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/push?action=init`;
  const response = await within(fetch(url), PUSH_SETUP_TIMEOUT_MS);
  if (!response.ok) throw new Error('push_key_failed');
  const body = await within(response.json() as Promise<{ publicKey?: string }>, PUSH_SETUP_TIMEOUT_MS);
  if (!body.publicKey) throw new Error('no_push_key');
  return body.publicKey;
}

async function save(sub: PushSubscription, lang: string) {
  const j = sub.toJSON();
  const { error } = await within(
    supabase.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_lang: lang }),
    PUSH_SETUP_TIMEOUT_MS,
  );
  if (error) throw error;
}

export async function pushState(): Promise<PushState> {
  const no = supported();
  if (no) return no;
  if (Notification.permission === 'denied') return 'denied';
  const reg = await within(navigator.serviceWorker.getRegistration(), PUSH_SETUP_TIMEOUT_MS);
  const sub = reg ? await within(reg.pushManager.getSubscription(), PUSH_SETUP_TIMEOUT_MS) : null;
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Ask the browser (this must run from a tap) and subscribe this device. */
export async function enablePush(lang: string): Promise<PushState> {
  const no = supported();
  if (no) return no;
  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await within(Notification.requestPermission(), PUSH_PERMISSION_TIMEOUT_MS);
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  const existing = await within(reg.pushManager.getSubscription(), PUSH_SETUP_TIMEOUT_MS);
  const sub = existing ?? await within(
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(await publicKey()) }),
    PUSH_SETUP_TIMEOUT_MS,
  );
  try {
    await save(sub, lang);
  } catch (error) {
    // A browser-only subscription is useless and would falsely make the UI say "on".
    await within(sub.unsubscribe(), PUSH_SETUP_TIMEOUT_MS).catch(() => false);
    throw error;
  }
  return 'on';
}

/** The player turned notifications off on this device on purpose (so they are never switched back on by themselves). */
const OFF_KEY = 'capicua.push.off';
const choseOff = () => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } };
function rememberOff(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, '1');
    else localStorage.removeItem(OFF_KEY);
  } catch { /* private mode: nothing to remember */ }
}

/**
 * Switch this device back on without asking? Yes when the browser already has the player's
 * permission but holds no subscription — how a phone ends up after signing out and in again
 * (signing out drops the subscription), or after the browser threw its subscription away —
 * unless the player turned notifications off here. No tap is needed: the permission is there.
 */
export const shouldRestorePush = (state: PushState, permission: string | undefined, turnedOff: boolean) =>
  state === 'off' && permission === 'granted' && !turnedOff;

export async function disablePush(): Promise<PushState> {
  const reg = await within(navigator.serviceWorker.getRegistration(), PUSH_SETUP_TIMEOUT_MS);
  const sub = reg ? await within(reg.pushManager.getSubscription(), PUSH_SETUP_TIMEOUT_MS) : null;
  if (sub) {
    const { error } = await within(supabase.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }), PUSH_SETUP_TIMEOUT_MS);
    if (error) throw error;
    await within(sub.unsubscribe(), PUSH_SETUP_TIMEOUT_MS);
  }
  return 'off';
}

/**
 * The device's notification state for the signed-in player. If this device is
 * already subscribed, it's (re)linked to whoever is signed in now, in their
 * language; signing out unsubscribes it so the next person doesn't get the
 * previous player's notifications.
 */
export function usePush(uid: string | undefined, lang: string) {
  const [state, setState] = useState<PushState>('off');
  /** The device has been asked (until then `state` is only a placeholder). */
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<PushIssue>(null);

  useEffect(() => {
    if (!uid || !onlineEnabled) return;
    let alive = true;
    pushState().catch(() => 'off' as const).then(async (found) => {
      if (!alive) return;
      let s = found;
      const permission = typeof Notification === 'undefined' ? undefined : Notification.permission;
      const restore = shouldRestorePush(s, permission, choseOff());
      // Permission given, subscription gone: put it back quietly instead of asking the player again.
      if (restore) s = await enablePush(lang).catch(() => 'off' as const);
      if (!alive) return;
      setState(s);
      setReady(true);
      if (s === 'on' && !restore) {
        const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
        if (sub) save(sub, lang).catch(() => {});
      }
    });
    return () => { alive = false; };
  }, [uid, lang]);

  useEffect(() => {
    if (!onlineEnabled) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT' || !('serviceWorker' in navigator)) return;
      navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const toggle = useCallback(async () => {
    setBusy(true);
    setIssue(null);
    try {
      const next = state === 'on' ? await disablePush() : await enablePush(lang);
      // Their own choice sticks: off stays off until they turn it on again.
      rememberOff(state === 'on' && next === 'off');
      setState(next);
      if (state !== 'on' && next === 'off') setIssue('dismissed');
    } catch {
      setIssue('failed');
      setState(await pushState().catch(() => 'off' as const));
    } finally {
      setBusy(false);
    }
  }, [state, lang]);

  /** Ask the device again (after the player changed it in the phone's settings). */
  const refresh = useCallback(async () => {
    setIssue(null);
    setState(await pushState().catch(() => 'off' as const));
    setReady(true);
  }, []);

  return { state, ready, busy, issue, toggle, refresh };
}

/** Worth asking about on this device (unsupported browsers are left alone). */
export const pushNeedsPrompt = (push: Push) => push.ready && (push.state === 'off' || push.state === 'denied' || push.state === 'install');

export type Push = ReturnType<typeof usePush>;
