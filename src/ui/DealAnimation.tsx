// Barajando y repartiendo: at the start of a hand the 28 fichas are shuffled face down in the middle of
// the table and dealt out, one to each player in turn. Mine fly to my rack (where the real fichas then
// turn face up), the rivals' go to their chairs, and in 1 vs 1 the rest slide to the pile.
// Decoration only: it draws over the table, changes nothing in it, and a tap anywhere ends it.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { DealPlan } from '../lib/dealFx';
import { playDealSfx } from '../lib/sfx';
import { navidadDeal } from '../lib/navidadSfx';

/** Size of a ficha in the shuffle, before it is scaled to where it lands. */
const W = 22;
const H = 44;

/** False when the player asked their device for less motion: then nothing is animated. */
export const motionOk = () => typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const px = (n: number) => `${n.toFixed(1)}px`;
const deg = (n: number) => `${n.toFixed(1)}deg`;

interface Props {
  plan: DealPlan;
  /** Where each place in the dealing order sits: a selector inside the table, or 'me' for the bottom seat. */
  seats: string[];
  onDone: () => void;
}

export function DealAnimation({ plan, seats, onDone }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const [tiles, setTiles] = useState<CSSProperties[] | null>(null);

  // Measure the table once (before the first paint) and give every ficha its path.
  useLayoutEffect(() => {
    const el = layer.current;
    const root = el?.parentElement;
    if (!el || !root) return;
    const L = el.getBoundingClientRect();
    const spot = (node: Element | null) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return r.width || r.height ? { x: r.left + r.width / 2 - L.left, y: r.top + r.height / 2 - L.top, w: r.width, h: r.height } : null;
    };
    const felt = spot(root.querySelector('.board-wrap')) ?? spot(root.querySelector('.felt')) ?? { x: L.width / 2, y: L.height / 2, w: L.width, h: L.height };
    const rack = [...root.querySelectorAll('.hand-tile')].map(spot); // a hidden rack (watching) measures as nothing: those go to the seat
    const self = spot(root.querySelector('.self-seat .avatar')) ?? { x: felt.x, y: felt.y + felt.h / 2, w: 0, h: 0 };
    const pile = spot(root.querySelector('.boneyard .pile')) ?? spot(root.querySelector('.boneyard')) ?? { x: felt.x + felt.w / 2 - 30, y: felt.y + felt.h / 2 - 30, w: 0, h: 0 };
    const chairs = seats.map((sel) => (sel === 'me' ? null : spot(root.querySelector(`${sel} .avatar`)) ?? spot(root.querySelector(sel))));
    // The heap in the middle: wide enough to see the fichas slide over each other, never wider than the felt.
    const rx = Math.min(felt.w * 0.3, 104);
    const ry = Math.min(felt.h * 0.2, 62);
    setTiles(plan.tiles.map((tile, i) => {
      const a0 = rand(0, Math.PI * 2);
      const turn = (i % 2 ? 1 : -1) * rand(1.6, 2.6); // half the fichas go round one way, half the other
      const at = (a: number, k: number) => ({ x: felt.x + Math.cos(a) * rx * k, y: felt.y + Math.sin(a) * ry * k });
      const p0 = at(a0, rand(0.35, 1));
      const p1 = at(a0 + turn, rand(0.45, 1.05));
      const p2 = at(a0 + turn * 1.9, rand(0.3, 0.9));
      const p3 = at(a0 + turn * 2.4, rand(0.1, 0.55));
      let to = { x: pile.x + rand(-5, 5), y: pile.y + rand(-4, 4) };
      let scale = 0.6;
      let rot = 90 + rand(-12, 12);
      if (tile.to >= 0) {
        const mine = seats[tile.to] === 'me';
        const slot = mine ? rack[tile.slot] : null;
        const chair = mine ? self : chairs[tile.to] ?? self;
        to = slot ? { x: slot.x, y: slot.y } : { x: chair.x + rand(-4, 4), y: chair.y + rand(-3, 3) };
        scale = slot ? Math.max(0.5, Math.min(slot.w / W, slot.h / H)) : 0.5;
        rot = slot ? 0 : rand(-24, 24);
      }
      return {
        '--x0': px(p0.x), '--y0': px(p0.y), '--r0': deg(rand(-180, 180)),
        '--x1': px(p1.x), '--y1': px(p1.y), '--r1': deg(rand(-200, 200)),
        '--x2': px(p2.x), '--y2': px(p2.y), '--r2': deg(rand(-200, 200)),
        '--x3': px(p3.x), '--y3': px(p3.y), '--r3': deg(rand(-40, 40) + (i % 3 === 0 ? 90 : 0)),
        '--tx': px(to.x), '--ty': px(to.y), '--tr': deg(rot), '--ts': scale.toFixed(3),
        '--at': `${tile.at}ms`,
        zIndex: plan.tiles.length - i,
      } as CSSProperties;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The rattle of the shuffle and a tick for each ficha dealt (in Navidad, sleigh bells over both);
  // cut short if the animation is.
  useEffect(() => {
    const stops = [playDealSfx(plan), navidadDeal(plan.total)];
    return () => stops.forEach((stop) => stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // It ends by itself, and at once if the app goes to the background.
  useEffect(() => {
    const id = setTimeout(onDone, plan.total + 40);
    const hidden = () => { if (document.visibilityState === 'hidden') onDone(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', hidden); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={layer} className="deal-layer" aria-hidden onPointerDown={onDone}
      style={{ '--sh': `${plan.shuffleMs}ms`, '--fly': `${plan.flyMs}ms` } as CSSProperties}>
      {tiles?.map((style, i) => <i key={i} className="deal-tile" style={style} />)}
    </div>
  );
}
