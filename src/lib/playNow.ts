// «Jugar ahora», tapped by someone who still has to come in: once they're in (as a guest, with
// Google, with their email — even after the round trip to Google) they go straight to the game
// they asked for, instead of landing on the home screen to tap again.
const KEY = 'capicua.playNow';
/** A sign-in takes a moment; an intent older than this is stale. */
const FRESH_MS = 10 * 60_000;

export function rememberPlayNow(now = Date.now()) {
  try { sessionStorage.setItem(KEY, String(now)); } catch { /* private mode */ }
}

/** Was «Jugar ahora» tapped just before signing in? Answers once. */
export function takePlayNow(now = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return at > 0 && now - at < FRESH_MS;
  } catch {
    return false;
  }
}
