// Drawings for the look «El patio»: the plastic chair seen from above, the ficha with its brass pin,
// the things that lie around the patio (plant, radio, cafecito) and the December ones (lucecitas,
// charamico, flor de pascua, garland). Original artwork, drawn here as inline SVG: no image files.
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { NAVIDAD } from '../lib/skin';

/** Fixed "random" numbers, so every render draws the same leaves and confetti. */
function rng(seed: number) {
  return () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
}
const ring = <T,>(n: number, fn: (angle: number, i: number) => T): T[] => Array.from({ length: n }, (_, i) => fn((i * 360) / n, i));

// ---------- chairs ----------

export type ChairColor = 'blue' | 'red' | 'grn' | 'amb' | 'plain';

/** One plastic patio chair from above: feet, armrests, seat, curved slatted back. Backrest on top at 0°. */
export function ChairArt({ rot = 0 }: { rot?: 0 | 90 | 180 | 270 }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <g transform={`rotate(${rot} 60 60)`}>
        <g className="c-d"><ellipse cx="21" cy="26" rx="6" ry="6.5" /><ellipse cx="99" cy="26" rx="6" ry="6.5" /><ellipse cx="16" cy="104" rx="7" ry="7.5" /><ellipse cx="104" cy="104" rx="7" ry="7.5" /></g>
        <path className="c-m" d="M9 42Q8 31 18 28L27 26Q33 26 33 32V87Q33 97 24 99Q14 101 12 91Z" />
        <path className="c-m" d="M111 42Q112 31 102 28L93 26Q87 26 87 32V87Q87 97 96 99Q106 101 108 91Z" />
        <path className="c-l" d="M28 34H92V90Q92 109 76 109H44Q28 109 28 90Z" />
        <path className="c-pan" d="M35 42H85V88Q85 102 73 102H47Q35 102 35 88Z" />
        <g className="c-slot"><rect x="47" y="58" width="26" height="3.2" rx="1.6" /><rect x="47" y="67" width="26" height="3.2" rx="1.6" /><rect x="47" y="76" width="26" height="3.2" rx="1.6" /></g>
        <path className="c-m" d="M10 42C8 7 112 7 110 42L98 42C98 23 22 23 22 42Z" />
        <path className="c-rim" d="M15 34C19 10 101 10 105 34" />
        {[-30, -15, 0, 15, 30].map((a) => {
          const r = (a * Math.PI) / 180;
          const x = 60 + 74 * Math.sin(r);
          const y = 94.5 - 74 * Math.cos(r);
          return <rect key={a} className="c-slot" x={x - 2.3} y={y - 5.2} width="4.6" height="10.4" rx="2.3" transform={`rotate(${a} ${x.toFixed(1)} ${y.toFixed(1)})`} />;
        })}
      </g>
    </svg>
  );
}

/**
 * A chair with whoever sits in it. `children` is what goes on the seat (an avatar, or the "+" of a
 * free chair). The chair is decoration; the element that can be tapped is the caller's.
 */
export function Chair({ color = 'plain', rot = 0, empty, mine, className = '', style, children }: {
  color?: ChairColor; rot?: 0 | 90 | 180 | 270; empty?: boolean; mine?: boolean;
  className?: string; style?: CSSProperties; children?: ReactNode;
}) {
  return (
    <span className={`p-ch ${color} r${rot} ${empty ? 'empty' : ''} ${mine ? 'mine' : ''} ${className}`} style={style}>
      <ChairArt rot={rot} />
      {children}
    </span>
  );
}

// ---------- fichas ----------

// Pip places inside one 100×100 half, the way a real ficha has them.
const ART_PIPS: [number, number][][] = [
  [],
  [[50, 50]],
  [[27, 27], [73, 73]],
  [[27, 27], [50, 50], [73, 73]],
  [[27, 27], [73, 27], [27, 73], [73, 73]],
  [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  [[27, 24], [27, 50], [27, 76], [73, 24], [73, 50], [73, 76]],
];

/**
 * A ficha as an object: ivory body twice as long as wide, two halves, the line and the brass pin.
 * For pictures (mode buttons, decoration) — the fichas in play are still drawn by Tile.tsx.
 */
function fichaBody(a: number, b: number) {
  const half = (n: number, oy: number) => ART_PIPS[n].map(([x, y], i) => <circle key={`${oy}-${i}`} className="pip" cx={x} cy={y + oy} r="9.4" />);
  return (
    <>
      <rect className="tb" x="3" y="7" width="94" height="191" rx="15" />
      <rect className="tf" x="3" y="3" width="94" height="190" rx="15" />
      <rect className="th" x="8" y="8" width="84" height="180" rx="11" />
      <line className="td" x1="16" y1="98" x2="84" y2="98" />
      {half(a, 0)}{half(b, 96)}
      <circle className="tpin" cx="50" cy="98" r="5" />
    </>
  );
}

export function FichaArt({ a, b, across, className = '' }: { a: number; b: number; across?: boolean; className?: string }) {
  return across
    ? <svg className={`p-ficha across ${className}`} viewBox="0 0 200 100" aria-hidden="true"><g transform="translate(0,100) rotate(-90)">{fichaBody(a, b)}</g></svg>
    : <svg className={`p-ficha ${className}`} viewBox="0 0 100 200" aria-hidden="true">{fichaBody(a, b)}</svg>;
}

/**
 * The picture on a mode button, made of real fichas: 1 vs 1 is a [1|1], 2 vs 2 a [2|2], Todos four
 * fichas held like a hand (they only touch at the bottom corners, so every pip, line and pin shows),
 * Arcade a [2|2] with a gold bolt on a coin off its corner, clear of every pip. One drawing each, so
 * it scales as a whole to whatever room the button has.
 */
export function ModeArt({ mode }: { mode: '1v1' | '2v2' | 'ffa' | 'arcade' | (string & {}) }) {
  if (mode === 'ffa') {
    const fan: [number, number, number][] = [[6, 4, -15], [5, 5, -5], [3, 2, 5], [4, 1, 15]];
    return (
      <svg className="p-ficha p-art fan" viewBox="-182 -6 464 252" aria-hidden="true">
        {fan.map(([a, b, r]) => <g key={r} transform={`rotate(${r} 50 690)`}>{fichaBody(a, b)}</g>)}
      </svg>
    );
  }
  const n = mode === '1v1' ? 1 : 2;
  const ficha = <g transform="translate(0,100) rotate(-90)">{fichaBody(n, n)}</g>;
  if (mode !== 'arcade') {
    return <svg className="p-ficha p-art" viewBox="-8 -17 216 134" aria-hidden="true"><g transform="rotate(-9 100 50)">{ficha}</g></svg>;
  }
  return (
    <svg className="p-ficha p-art bolt" viewBox="-10 -18 270 160" aria-hidden="true">
      <defs>
        <radialGradient id="p-coin-g" cx="0.34" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff6c9" /><stop offset="0.48" stopColor="#ffcf45" /><stop offset="1" stopColor="#e39a12" />
        </radialGradient>
      </defs>
      <g transform="rotate(-9 100 50)">
        {ficha}
        <circle cx="211" cy="125" r="35" fill="#a86c06" />
        <circle cx="211" cy="121" r="35" fill="url(#p-coin-g)" />
        <path d="M13 2L5 13.5h6L10 22l8-11.5h-6z" fill="#fff6c9" stroke="#7a4d03" strokeWidth="1.6" strokeLinejoin="round" transform="translate(211 121) rotate(18) scale(1.9) translate(-11.5 -12)" />
      </g>
    </svg>
  );
}

// ---------- things around the patio ----------

function starPath(cx: number, cy: number, R: number, r: number) {
  let p = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r : R;
    p += `${i ? 'L' : 'M'}${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`;
  }
  return `${p}Z`;
}

const pot = <><circle cx="50" cy="50" r="27" fill="#b9603a" /><circle cx="50" cy="50" r="23" fill="#d98659" /><circle cx="50" cy="50" r="19" fill="#4f3323" /></>;

function Plant() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {pot}
      {ring(9, (a, i) => <path key={`a${i}`} d="M50 50Q66 30 50 3Q34 30 50 50Z" fill={['#2f9a5c', '#3fb56e', '#1f7c49'][i % 3]} transform={`rotate(${a + 8} 50 50)`} />)}
      {ring(6, (a, i) => <path key={`b${i}`} d="M50 50Q60 38 50 22Q40 38 50 50Z" fill="#58cc85" transform={`rotate(${a + 30} 50 50)`} />)}
    </svg>
  );
}

/** Flor de pascua (poinsettia) in the same pot. */
function Pascua() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {pot}
      {ring(6, (a, i) => <path key={`l${i}`} d="M50 50Q68 32 50 2Q32 32 50 50Z" fill={i % 2 ? '#2a8f52' : '#1f7c49'} transform={`rotate(${a + 30} 50 50)`} />)}
      {ring(6, (a, i) => (
        <g key={`r${i}`} transform={`rotate(${a} 50 50)`}>
          <path d="M50 50Q65 36 50 9Q35 36 50 50Z" fill={i % 2 ? '#d8262f' : '#b81822'} />
          <path d="M50 46L50 16" stroke="#8f0f18" strokeWidth="1.4" strokeLinecap="round" opacity=".6" />
        </g>
      ))}
      {ring(5, (a, i) => <path key={`s${i}`} d="M50 50Q59 41 50 26Q41 41 50 50Z" fill="#ef4a4f" transform={`rotate(${a + 20} 50 50)`} />)}
      {ring(5, (a, i) => <circle key={`y${i}`} cx="50" cy="44.5" r="2.6" fill="#ffd84a" stroke="#b97a0c" strokeWidth=".8" transform={`rotate(${a} 50 50)`} />)}
      <circle cx="50" cy="50" r="2.6" fill="#ffd84a" stroke="#b97a0c" strokeWidth=".8" />
    </svg>
  );
}

/** A cafecito on its saucer. */
function Cup() {
  return (
    <svg viewBox="0 0 70 60" aria-hidden="true">
      <circle cx="30" cy="30" r="27" fill="#fff" /><circle cx="30" cy="30" r="27" fill="none" stroke="#d9d2c2" strokeWidth="2.4" /><circle cx="30" cy="30" r="19" fill="none" stroke="#e6dfd0" strokeWidth="1.6" />
      <rect x="45" y="25" width="19" height="10" rx="5" fill="#fff" stroke="#d9d2c2" strokeWidth="2" /><circle cx="30" cy="30" r="16" fill="#fdfbf5" stroke="#cfc7b5" strokeWidth="2" /><circle cx="30" cy="30" r="12" fill="#4a2a15" />
      <path d="M22 27a9 9 0 0 1 9-6" fill="none" stroke="#8a5a33" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** A small transistor radio lying on the floor. */
function Radio() {
  const dots: ReactNode[] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) dots.push(<circle key={`${x}-${y}`} cx={17 + x * 6.5} cy={22 + y * 6.5} r="1.9" />);
  return (
    <svg viewBox="0 -18 110 98" aria-hidden="true">
      <path d="M84 12L104 -12" stroke="#9aa3a8" strokeWidth="2.4" strokeLinecap="round" /><circle cx="104" cy="-12" r="2.6" fill="#c7cdd0" />
      <rect x="6" y="10" width="92" height="56" rx="10" fill="#d9534a" /><rect x="6" y="10" width="92" height="56" rx="10" fill="none" stroke="#a5362f" strokeWidth="2.4" /><rect x="11" y="15" width="40" height="46" rx="6" fill="#f3e9d2" />
      <g fill="#8a7b63">{dots}</g>
      <circle cx="74" cy="31" r="12" fill="#f3e9d2" stroke="#a5362f" strokeWidth="2" /><path d="M74 31L80 24" stroke="#a5362f" strokeWidth="2.6" strokeLinecap="round" /><rect x="60" y="50" width="28" height="6" rx="3" fill="#f3e9d2" />
    </svg>
  );
}

/** Charamico: the white-painted branch tree sold on Dominican streets, in a red pot, with baubles and a gold star. */
function Charamico() {
  const cols = ['#d8262f', '#f6b530', '#2a9d5c', '#3d86e2'];
  const twigs: [string, number][] = [];
  const balls: ReactNode[] = [];
  const twig = (x1: number, y1: number, x2: number, y2: number, w: number) => { twigs.push([`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`, w]); };
  twig(50, 120, 50, 20, 4);
  for (let k = 0; k < 8; k++) {
    const y = 110 - k * 11.5;
    const L = 41 - k * 4.9;
    [-1, 1].forEach((sd, j) => {
      const x2 = 50 + sd * L;
      const y2 = y - L * 0.42;
      twig(50, y, x2, y2, 3);
      twig(50 + sd * L * 0.45, y - L * 0.19, 50 + sd * L * 0.62, y - L * 0.19 - L * 0.3, 2.2);
      twig(50 + sd * L * 0.7, y - L * 0.29, 50 + sd * L * 0.98, y - L * 0.2, 2.2);
      balls.push(<circle key={`a${k}${j}`} cx={x2.toFixed(1)} cy={(y2 + 3.4).toFixed(1)} r="3.9" fill={cols[(k * 2 + j) % 4]} stroke="rgba(0,0,0,.28)" strokeWidth="1" />);
      if (k % 2 === j) balls.push(<circle key={`b${k}${j}`} cx={(50 + sd * L * 0.5).toFixed(1)} cy={(y - L * 0.2 + 4).toFixed(1)} r="3.2" fill={cols[(k + j + 1) % 4]} stroke="rgba(0,0,0,.28)" strokeWidth="1" />);
    });
  }
  return (
    <svg viewBox="0 0 100 140" aria-hidden="true">
      <path d="M36 118H64L60 137H40Z" fill="#d8262f" stroke="#9a121b" strokeWidth="2.2" strokeLinejoin="round" /><path d="M37.4 124H62.6" stroke="#ffd84a" strokeWidth="3.4" />
      <g fill="none" stroke="#aebbc2" strokeLinecap="round">{twigs.map(([d, w], i) => <path key={i} d={d} strokeWidth={w + 2.4} />)}</g>
      <g fill="none" stroke="#fff" strokeLinecap="round">{twigs.map(([d, w], i) => <path key={i} d={d} strokeWidth={w} />)}</g>
      {balls}
      <circle cx="50" cy="15" r="13" fill="#ffd84a" opacity=".35" />
      <path d={starPath(50, 15, 12, 5.2)} fill="#ffd84a" stroke="#b97a0c" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** A wrapped present from above. */
function Present() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect x="12" y="16" width="76" height="72" rx="9" fill="#d8262f" /><rect x="12" y="16" width="76" height="72" rx="9" fill="none" stroke="#9a121b" strokeWidth="3" />
      <rect x="42" y="16" width="16" height="72" fill="#ffd84a" /><rect x="12" y="44" width="76" height="16" fill="#ffd84a" />
      <path d="M50 52C34 30 14 34 22 46C28 54 42 54 50 52ZM50 52C66 30 86 34 78 46C72 54 58 54 50 52Z" fill="#ffe98a" stroke="#b97a0c" strokeWidth="2.6" strokeLinejoin="round" /><circle cx="50" cy="52" r="6.5" fill="#ffd84a" stroke="#b97a0c" strokeWidth="2.4" />
    </svg>
  );
}

/** A red ribbon bow. */
function Bow() {
  return (
    <svg viewBox="0 0 100 70" aria-hidden="true">
      <path d="M50 34L34 66L44 60L48 68ZM50 34L66 66L56 60L52 68Z" fill="#b81822" />
      <path d="M50 32C30 6 4 10 8 30C11 46 34 42 50 32ZM50 32C70 6 96 10 92 30C89 46 66 42 50 32Z" fill="#e2333c" stroke="#9a121b" strokeWidth="2.6" strokeLinejoin="round" /><ellipse cx="50" cy="32" rx="8" ry="9" fill="#d8262f" stroke="#9a121b" strokeWidth="2.4" />
    </svg>
  );
}

/** A plain red hat, for the corner of the sign. */
function Hat() {
  return (
    <svg viewBox="0 0 100 90" aria-hidden="true">
      <path d="M14 64C18 30 44 6 72 12C84 15 92 26 92 36L80 34C72 26 66 30 70 62Z" fill="#d8262f" stroke="#9a121b" strokeWidth="2.6" strokeLinejoin="round" />
      <rect x="6" y="58" width="72" height="20" rx="10" fill="#fff" stroke="#d9d2c2" strokeWidth="2.4" /><circle cx="90" cy="38" r="9" fill="#fff" stroke="#d9d2c2" strokeWidth="2.4" />
    </svg>
  );
}

function GoldStar() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path d={starPath(50, 52, 46, 19)} fill="#ffd84a" stroke="#b97a0c" strokeWidth="4" strokeLinejoin="round" />
      <path d={starPath(50, 52, 22, 9)} fill="#fff3b8" />
    </svg>
  );
}

/** A green garland with baubles, to lay along the top of the sign. */
function Garland() {
  const rnd = rng(3);
  const leaves = Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    const x = 6 + t * 288;
    const y = 13 + Math.sin(t * Math.PI * 4) * 4.5 + (rnd() * 4 - 2);
    return <ellipse key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} rx="9" ry="4.6" fill={['#1f7c49', '#2a9d5c', '#176138'][i % 3]} transform={`rotate(${Math.round(rnd() * 180)} ${x.toFixed(1)} ${y.toFixed(1)})`} />;
  });
  return (
    <svg viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">
      {leaves}
      {[40, 112, 188, 260].map((x, k) => <circle key={x} cx={x} cy={15 + (k % 2 ? 3 : -2)} r="5" fill={k % 2 ? '#ffd84a' : '#d8262f'} stroke="rgba(0,0,0,.25)" strokeWidth="1" />)}
    </svg>
  );
}

const PROPS = { plant: Plant, pascua: Pascua, cup: Cup, radio: Radio, charamico: Charamico, present: Present, bow: Bow, hat: Hat, gstar: GoldStar, garland: Garland };
export type PropKind = keyof typeof PROPS;

/** One of the patio's objects. Decoration only: it never takes a tap and is hidden from screen readers. */
export function Prop({ kind, className = '', style }: { kind: PropKind; className?: string; style?: CSSProperties }) {
  const Art = PROPS[kind];
  return <i className={`p-prop p-${kind} ${className}`} style={style} aria-hidden="true"><Art /></i>;
}

/** Leaf shade from a tree that stands off the top-left corner: soft leaf shapes, thicker near the corner. */
function Dapple() {
  const leaves = useMemo(() => {
    const rnd = rng(11);
    return Array.from({ length: 84 }, (_, i) => {
      const a = (rnd() * Math.PI) / 2;
      const d = Math.pow(rnd(), 0.75) * 330;
      const x = d * Math.cos(a);
      const y = d * Math.sin(a);
      const r = Math.max(9, 30 + rnd() * 26 - d * 0.07);
      return <ellipse key={i} cx={x.toFixed(0)} cy={y.toFixed(0)} rx={r.toFixed(0)} ry={(r * 0.5).toFixed(0)} transform={`rotate(${Math.round(rnd() * 180)} ${x.toFixed(0)} ${y.toFixed(0)})`} />;
    });
  }, []);
  return <svg viewBox="0 0 340 340" aria-hidden="true"><g fill="#1c4656" fillOpacity=".15">{leaves}</g></svg>;
}

/** Lucecitas: a wire with coloured bulbs, hung across the patio in December. */
export function Lights({ one, className = '' }: { one?: boolean; className?: string }) {
  const cols = ['#ffd978', '#ff6b5e', '#7fe08a', '#ffd978', '#7cc7ff', '#ff9a4a', '#ffd978'];
  const strand = (y0: number, sag: number, n: number, shift: number, key: string) => {
    const bulbs = Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5 + shift) / n;
      const x = (1 - t) * (1 - t) * -10 + 2 * (1 - t) * t * 195 + t * t * 400;
      const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (y0 + sag * 2) + t * t * (y0 + 4);
      const c = cols[(i + (shift ? 3 : 0)) % cols.length];
      return (
        <g key={i} className="p-bulb" style={{ animationDelay: `${(i % 4) * 0.45}s` }}>
          <circle cx={x.toFixed(1)} cy={(y + 5).toFixed(1)} r="13" fill={c} opacity=".2" /><circle cx={x.toFixed(1)} cy={(y + 5).toFixed(1)} r="7.5" fill={c} opacity=".34" />
          <rect x={(x - 1.6).toFixed(1)} y={(y - 0.5).toFixed(1)} width="3.2" height="3.4" fill="#243038" /><ellipse cx={x.toFixed(1)} cy={(y + 5.6).toFixed(1)} rx="3.3" ry="4" fill={c} /><ellipse cx={(x - 0.9).toFixed(1)} cy={(y + 4.6).toFixed(1)} rx="1" ry="1.5" fill="#fff" opacity=".9" />
        </g>
      );
    });
    return <g key={key}><path d={`M-10 ${y0} Q195 ${y0 + sag * 2} 400 ${y0 + 4}`} fill="none" stroke="#243038" strokeWidth="1.6" />{bulbs}</g>;
  };
  return (
    <i className={`p-lights ${className}`} aria-hidden="true">
      <svg viewBox="0 -8 390 64" preserveAspectRatio="none">
        {one ? strand(0, 9, 10, 0, 'a') : [strand(4, 14, 9, 0, 'a'), strand(0, 5, 7, 0.3, 'b')]}
      </svg>
    </i>
  );
}

/**
 * What lies behind a patio screen: the leaf shade in the corner and, in December, the lucecitas.
 * Put it first inside the screen; it sits under everything and takes no taps.
 */
export function PatioGround({ lights = true }: { lights?: boolean }) {
  return (
    <>
      <i className="p-shade" aria-hidden="true"><Dapple /></i>
      {NAVIDAD && lights && <Lights />}
    </>
  );
}

/** Confetti at fixed places (the same on every render); red, green and gold in December. */
export function PatioConfetti({ n = 46 }: { n?: number }) {
  const bits = useMemo(() => {
    const cols = NAVIDAD ? ['#d8262f', '#2a9d5c', '#f6b530', '#fff6d8', '#d8262f', '#2a9d5c'] : ['#f5a623', '#3f88e0', '#de4d40', '#2aa565', '#fff6d8', '#b58cff'];
    const rnd = rng(7);
    return Array.from({ length: n }, (_, i) => {
      const w = 5 + rnd() * 6;
      return <i key={i} style={{ left: `${(rnd() * 100).toFixed(1)}%`, top: `${(rnd() * 100).toFixed(1)}%`, width: w, height: w * (rnd() > 0.5 ? 1.9 : 0.9), background: cols[i % cols.length], transform: `rotate(${Math.round(rnd() * 180)}deg)` }} />;
    });
  }, [n]);
  return <span className="p-confetti" aria-hidden="true">{bits}</span>;
}
