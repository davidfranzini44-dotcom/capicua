// Christmas touches on the game's sounds, only while the Navidad skin is on. Like every sound they go
// through the «Sonidos» switch, and nothing here plays by itself: each one answers something that
// happened (a deal, a capicúa, a win, the Aguinaldo). All synthesised: sleigh bells and small bells,
// no recordings and no tune.
import { NAVIDAD } from './skin';
import { playSynth } from './sfx';

const nothing = () => {};

/** Sleigh bells over the shuffle and deal (`totalMs`: how long it lasts). Returns a function that cuts them short. */
export const navidadDeal = (totalMs: number): (() => void) => (NAVIDAD ? playSynth('sleigh', 0, 1, { dur: Math.max(0.4, totalMs / 1000 - 0.25) }) : nothing);
/** A bell chime over ¡Capicúa!. */
export function navidadCapicua(delayMs: number) {
  if (NAVIDAD) playSynth('bell', delayMs);
}
/** Bells ringing when I win the game. */
export function navidadWin(delayMs: number) {
  if (NAVIDAD) playSynth('bell', delayMs, 1, { count: 3 });
}
/** The Aguinaldo (the daily gift) was collected. */
export function navidadGift() {
  if (NAVIDAD) playSynth('bellFlourish');
}
