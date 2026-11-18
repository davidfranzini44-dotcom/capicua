import { describe, expect, it } from 'vitest';
import { chargeOf, scatter, seededRandom, SLAM_FULL_MS, SLAM_TAP, type BoardTile } from '../src/lib/slam.ts';

// A short line: the winning ficha at the left end, the others running off to the right.
const line: BoardTile[] = [
  { key: 'win', x: 0, y: 0, vertical: false },
  { key: 'near', x: 2, y: 0, vertical: false },
  { key: 'mid', x: 6, y: 0, vertical: false },
  { key: 'far', x: 14, y: 0, vertical: false },
];
const dist = (k: { dx: number; dy: number }) => Math.hypot(k.dx, k.dy);

describe('slamming the last ficha', () => {
  it('a tap is a light slam; holding winds it up to full in about a second', () => {
    expect(chargeOf(0)).toBe(SLAM_TAP);
    expect(chargeOf(80)).toBeGreaterThan(SLAM_TAP);
    expect(chargeOf(SLAM_FULL_MS / 2)).toBeGreaterThan(0.75);
    expect(chargeOf(SLAM_FULL_MS)).toBe(1);
    expect(chargeOf(5000)).toBe(1);
  });

  it('knocks the others away from the impact, the nearer ones further and sooner', () => {
    const k = scatter(line, 'win', 1, false);
    expect(k.has('win')).toBe(false);
    for (const key of ['near', 'mid', 'far']) expect(k.get(key)!.dx).toBeGreaterThan(0); // away = to the right
    expect(dist(k.get('near')!)).toBeGreaterThan(dist(k.get('far')!));
    expect(k.get('near')!.delay).toBeLessThan(k.get('far')!.delay);
  });

  it('a harder slam knocks them further', () => {
    const soft = scatter(line, 'win', 0.3, false, seededRandom('x'));
    const hard = scatter(line, 'win', 1, false, seededRandom('x'));
    expect(dist(hard.get('near')!)).toBeGreaterThan(dist(soft.get('near')!) * 2);
  });

  it('a capicúa sends every ficha flying, however far it was', () => {
    const plain = scatter(line, 'win', 1, false);
    const cap = scatter(line, 'win', 1, true);
    for (const key of ['near', 'mid', 'far']) expect(dist(cap.get(key)!)).toBeGreaterThan(3.4);
    expect(dist(cap.get('far')!)).toBeGreaterThan(dist(plain.get('far')!) * 3);
    expect(Math.max(...[...cap.values()].map((x) => Math.abs(x.rot)))).toBeGreaterThan(60);
  });

  it('the same slam scatters the same way every time it is drawn', () => {
    expect(scatter(line, 'win', 0.8, false)).toEqual(scatter(line, 'win', 0.8, false));
    expect(scatter(line, 'nowhere', 1, true).size).toBe(0);
  });
});
