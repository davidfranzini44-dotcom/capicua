// Slamming the winning ficha: the wind-up while the player holds their last one, and where every
// other ficha on the board gets knocked to. Pure, so the motion can be checked without a screen.

/** A quick tap still slams, lightly. */
export const SLAM_TAP = 0.3;
/** Holding this long winds up a full slam. */
export const SLAM_FULL_MS = 950;
/** From the moment the winning ficha appears to the moment it hits the table (the CSS keeps to it). */
export const SLAM_IMPACT_MS = 230;

/** How hard a slam is after holding the ficha `heldMs`: from a tap's 0.3 up to 1, fast at first. */
export function chargeOf(heldMs: number): number {
  if (!(heldMs > 0)) return SLAM_TAP;
  const k = Math.min(1, heldMs / SLAM_FULL_MS);
  return Math.round((SLAM_TAP + (1 - SLAM_TAP) * (1 - (1 - k) ** 2)) * 100) / 100;
}

/** A ficha on the board, in board units (2×1 lying down, 1×2 standing). */
export interface BoardTile { key: string; x: number; y: number; vertical: boolean }

/** Where one ficha is knocked to, in board units: moved by (dx, dy), turned `rot` degrees, lifted `hop` on the way. */
export interface Knock { dx: number; dy: number; rot: number; hop: number; delay: number }

/** A random sequence seeded by a string (so a slam knocks the fichas the same way if it's drawn again). */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const centerOf = (t: BoardTile) => ({ x: t.x + (t.vertical ? 0.5 : 1), y: t.y + (t.vertical ? 1 : 0.5) });

/**
 * Where each ficha is knocked to when the one at `hitKey` is slammed down `strength` hard (0–1):
 * pushed away from the impact, the nearer ones further and sooner, each turned as it goes. A capicúa
 * sends every ficha flying across the table, however far it was.
 */
export function scatter(tiles: BoardTile[], hitKey: string, strength: number, capicua: boolean, rnd = seededRandom(hitKey)): Map<string, Knock> {
  const out = new Map<string, Knock>();
  const hit = tiles.find((t) => t.key === hitKey);
  if (!hit) return out;
  const c = centerOf(hit);
  const power = Math.min(1, Math.max(0, strength));
  for (const t of tiles) {
    if (t.key === hitKey) continue;
    const p = centerOf(t);
    const vx = p.x - c.x;
    const vy = p.y - c.y;
    const d = Math.hypot(vx, vy);
    // Away from the impact, give or take a little; a ficha right under it goes any way.
    const away = d > 0.05 ? Math.atan2(vy, vx) : rnd() * Math.PI * 2;
    const angle = away + (rnd() - 0.5) * 0.8;
    const push = capicua
      ? 3.5 + rnd() * 3.5 + d * 0.22
      : power * (2.6 + rnd() * 1.6) / (1 + d / 2.5);
    // Near the hit they spin; far away they only twist a little (a capicúa spins them all).
    const spin = capicua ? 260 : (12 + 90 * power) / (1 + d / 3);
    out.set(t.key, {
      dx: round(Math.cos(angle) * push),
      dy: round(Math.sin(angle) * push),
      rot: round((rnd() - 0.5) * 2 * spin),
      hop: round(capicua ? 1.2 + rnd() * 1.6 : push * 0.35),
      delay: Math.round(Math.min(220, d * 22)),
    });
  }
  return out;
}

const round = (n: number) => Math.round(n * 100) / 100;
