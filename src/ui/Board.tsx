import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Placed, Seat, Tile } from '../../supabase/functions/_shared/domino.ts';
import { useI18n } from '../i18n';
import { bestLimit, layoutBoard } from './boardLayout';
import type { OwnerRole } from './owners';
import { TileShape } from './Tile';
import { scatter, SLAM_IMPACT_MS } from '../lib/slam';

export function Board({ line, origin, newestKey, targets, selected, onPickSide, ownerOf, nameOf, lockedSide, ghostKeys, finish }: {
  line: Placed[];
  origin: number;
  newestKey: string | null;
  targets: ('L' | 'R')[];
  selected?: Tile | null;
  onPickSide: (side: 'L' | 'R') => void;
  /** Who played each tile, as a marker spot (me / partner / left…); null hides the markers. */
  ownerOf?: ((seat: Seat) => OwnerRole) | null;
  /** Player names by seat, for the board's accessible description and the tile tooltips. */
  nameOf?: (seat: Seat) => string;
  /** Arcade Candado: this end is closed for the next player (a padlock sits on it). */
  lockedSide?: 'L' | 'R' | null;
  /** Tiles shown as a preview of a power that hasn't been confirmed yet. */
  ghostKeys?: string[];
  /**
   * The hand was won by a domino: the newest ficha is slammed down this hard (0–1) and knocks the
   * rest around — all of them flying with a capicúa. Only when that ficha arrives while watching.
   */
  finish?: { strength: number; capicua: boolean } | null;
}) {
  const { lang } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // How long a row runs before the snake turns depends on the board's shape, so the tiles come out
  // as big as possible. It only changes when the screen does, never in the middle of a hand.
  const limit = useMemo(() => bestLimit(size.width, size.height), [size.width, size.height]);
  const layout = useMemo(() => layoutBoard(line, origin, limit), [line, origin, limit]);
  // Only tiles that arrive after this board mounted land with motion. Existing
  // tiles on reload and unconfirmed Arcade ghosts stay still.
  const seen = useRef<Set<string> | null>(null);
  /** Where the winning ficha hit, for the shockwave (board units). */
  const [impact, setImpact] = useState<{ x: number; y: number; strength: number; capicua: boolean } | null>(null);
  useLayoutEffect(() => {
    const visible = new Set(layout.tiles.filter((tile) => !ghostKeys?.includes(tile.key)).map((tile) => tile.key));
    if (seen.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const element = (key: string) => Array.from(box.current?.querySelectorAll<SVGGElement>('[data-tile-key]') ?? [])
        .find((el) => el.dataset.tileKey === key);
      const fresh = [...visible].filter((key) => !seen.current!.has(key));
      // The hand's winning ficha, seen arriving: it's slammed down instead of just landing.
      const slamKey = finish && newestKey && fresh.includes(newestKey) ? newestKey : null;
      for (const key of fresh) element(key)?.classList.add(key === slamKey ? 'slammer' : 'arriving');
      if (slamKey && finish) {
        const big = finish.capicua;
        for (const [key, k] of scatter(layout.tiles.filter((t) => visible.has(t.key)), slamKey, finish.strength, big)) {
          const el = element(key);
          if (!el) continue;
          el.style.setProperty('--dx', `${k.dx}px`);
          el.style.setProperty('--dy', `${k.dy}px`);
          el.style.setProperty('--rot', `${k.rot}deg`);
          el.style.setProperty('--hop', `${k.hop}px`);
          el.style.setProperty('--delay', `${k.delay + SLAM_IMPACT_MS}ms`);
          el.classList.add('knocked');
          if (big) el.classList.add('flying');
        }
        const hit = layout.tiles.find((t) => t.key === slamKey)!;
        setImpact({ x: hit.x + (hit.vertical ? 0.5 : 1), y: hit.y + (hit.vertical ? 1 : 0.5), strength: finish.strength, capicua: big });
        // The whole table jumps, and phones feel the hit.
        const felt = box.current?.closest<HTMLElement>('.felt');
        if (felt) {
          felt.style.setProperty('--shake', `${big ? 12 : 3 + 7 * finish.strength}px`);
          felt.classList.add('slam-shake');
          if (big) felt.classList.add('big');
          setTimeout(() => felt.classList.remove('slam-shake', 'big'), SLAM_IMPACT_MS + (big ? 900 : 600));
        }
        setTimeout(() => {
          if (document.visibilityState === 'visible') navigator.vibrate?.(big ? [70, 40, 160] : [Math.round(25 + 55 * finish.strength)]);
        }, SLAM_IMPACT_MS);
      }
    }
    seen.current = visible;
  }, [layout.tiles, ghostKeys, finish, newestKey]);
  const [vx, vy, vw, vh] = layout.viewBox;
  const scale = Math.min(size.width / vw, size.height / vh);
  const offsetX = (size.width - vw * scale) / 2;
  const offsetY = (size.height - vh * scale) / 2;
  const empty = line.length === 0;
  // Left to right along the chain, with who played each one.
  const wildWord = lang === 'es' ? 'comodín, era' : 'wildcard, was';
  const tilesText = line.map((p) => `${p.a}-${p.b}${p.phys ? ` (${wildWord} ${p.phys.join('-')})` : ''}${nameOf ? ` (${nameOf(p.seat)})` : ''}`).join(', ');
  const described = lang === 'es' ? `Mesa: ${tilesText || 'vacía'}` : `Board: ${tilesText || 'empty'}`;
  return (
    <div className="board-scene" ref={box}>
      <svg className="board" viewBox={`${vx} ${vy} ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={described}>
        {layout.tiles.map((t) => (
          <TileShape key={t.key} tileKey={t.key} x={t.x} y={t.y} vertical={t.vertical} first={t.first} second={t.second}
            className={`placed ${t.key === newestKey ? 'newest' : ''} ${ghostKeys?.includes(t.key) ? 'ghost' : ''}`}
            owner={ownerOf ? ownerOf(t.seat) : undefined} ownerName={nameOf?.(t.seat)}
            wild={t.wild}
            wildNote={t.wild ? `${lang === 'es' ? 'Comodín' : 'Wildcard'}: ${t.phys.join('-')} → ${t.first}-${t.second}` : undefined} />
        ))}
      </svg>
      {impact && (
        <span className={`slam-impact ${impact.capicua ? 'big' : ''}`} aria-hidden
          style={{ left: offsetX + (impact.x - vx) * scale, top: offsetY + (impact.y - vy) * scale, '--power': impact.strength } as CSSProperties} />
      )}
      {empty && <div className="opening-move">
        {selected && targets.length > 0
          ? <button onClick={() => onPickSide(targets[0])}>{lang === 'es' ? 'Colocar' : 'Play'} {selected.join('–')}</button>
          : <span>{lang === 'es' ? 'La mesa está lista' : 'The table is ready'}</span>}
      </div>}
      {layout.ends.map((e) => {
        const value = e.side === 'L' ? line[0].a : line[line.length - 1].b;
        const locked = lockedSide === e.side;
        const active = targets.includes(e.side) && !locked;
        const side = e.side === 'L' ? (lang === 'es' ? 'izquierda' : 'left') : (lang === 'es' ? 'derecha' : 'right');
        return <button key={e.side} className={`board-end ${active ? 'available' : ''} ${locked ? 'locked' : ''}`}
          style={{ left: offsetX + (e.x - vx) * scale, top: offsetY + (e.y - vy) * scale }}
          disabled={!active} onClick={() => onPickSide(e.side)}
          aria-label={`${locked ? (lang === 'es' ? 'Bloqueado' : 'Locked') : `${lang === 'es' ? 'Colocar' : 'Play'} ${selected?.join('–') ?? ''}`} · ${side} · ${value}`}>
          {locked && <i className="end-lock" aria-hidden>🔒</i>}
          <b>{value}</b>{active && <small>{lang === 'es' ? 'Aquí' : 'Here'}</small>}
        </button>;
      })}
    </div>
  );
}
