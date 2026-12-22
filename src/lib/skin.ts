// Which look the whole app wears. «El patio» is the look; ?look=clasico brings the previous one back
// (to compare, or to roll back). Over El patio there is a December skin: on by itself from 1 December
// to 6 January, and ?navidad=1 / ?navidad=0 forces it. Both answers stick for the tab, so moving around
// the app or coming back from sign-in keeps them.
//
// The look is one attribute on <html> (data-look, data-season): every patio style hangs from it, and
// it is set here, before the first render, so nothing is drawn in the wrong look.
import { isNavidad } from './season';

function asked(name: string, key: string, valid: readonly string[]): string | null {
  let value: string | null = null;
  try { value = new URLSearchParams(location.search).get(name); } catch { /* no address to read */ }
  try {
    if (value && valid.includes(value)) { sessionStorage.setItem(key, value); return value; }
    const kept = sessionStorage.getItem(key);
    return kept && valid.includes(kept) ? kept : null;
  } catch {
    return value && valid.includes(value) ? value : null;
  }
}

const look = asked('look', 'capicua.look', ['patio', 'clasico']) ?? 'patio';
const season = asked('navidad', 'capicua.navidad', ['1', '0']);

/** The patio look is on (false = the previous look, with ?look=clasico). */
export const PATIO = look === 'patio';
/** The December decoration is on. Decoration only: team colours, fichas and every button stay the same. */
export const NAVIDAD = PATIO && (season ? season === '1' : isNavidad(new Date()));

if (typeof document !== 'undefined') {
  const root = document.documentElement;
  root.dataset.look = look;
  if (NAVIDAD) root.dataset.season = 'navidad';
  else delete root.dataset.season;
  // The phone's status bar takes the colour of the patio floor instead of the old dark green.
  if (PATIO) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', NAVIDAD ? '#cfc6cf' : '#dfe6e0');
}
