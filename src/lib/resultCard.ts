// The picture of a finished game, for the group chat: the patio's mosaic floor, the wooden sign, and the
// score in chalk on the slate. Drawn here on a canvas (no server, nothing uploaded) and handed to
// the phone's share sheet; where files can't be shared it is saved to the phone instead.

export interface ResultCard {
  /** "¡Ganamos!" */
  title: string;
  /** Winner first. `names` as they read on the slate ("David y Fior"). */
  sides: { names: string; score: number; mine: boolean }[];
  /** Under the score: "a 200 puntos · 9 manos · 2 capicúas". */
  facts: string;
  /** "Juega gratis en capicua.fun" */
  footer: string;
  /** Arcade counts stars, not points. */
  stars?: boolean;
}

const W = 1080;
const H = 1080;
export const NUM = '"Baloo 2", "Rubik", system-ui, sans-serif';
export const CHALK = '"Caveat Brush", "Segoe Print", "Comic Sans MS", cursive';
export const LABEL = '"Nunito", "Rubik", system-ui, sans-serif';

export function rounded(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** Text that never runs past `max`: the size steps down until it fits. */
export function fit(c: CanvasRenderingContext2D, text: string, weight: string, size: number, family: string, max: number): number {
  let s = size;
  for (; s > 20; s -= 2) {
    c.font = `${weight} ${s}px ${family}`;
    if (c.measureText(text).width <= max) break;
  }
  return s;
}

const PIPS: Record<number, [number, number][]> = {
  0: [], 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
/** A ficha standing up, centred on (x, y). */
export function ficha(c: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number, a: number, b: number) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  const w = size, h = size * 2;
  c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 18; c.shadowOffsetX = 8; c.shadowOffsetY = 12;
  rounded(c, -w / 2, -h / 2, w, h, size * 0.16);
  c.fillStyle = '#fbf6e9'; c.fill();
  c.shadowColor = 'transparent';
  c.lineWidth = size * 0.035; c.strokeStyle = '#cdbf9c'; c.stroke();
  c.beginPath(); c.moveTo(-w * 0.36, 0); c.lineTo(w * 0.36, 0); c.lineWidth = size * 0.045; c.strokeStyle = '#3a2a1c'; c.stroke();
  c.fillStyle = '#2a211a';
  for (const [n, cy] of [[a, -h / 4], [b, h / 4]] as const) {
    for (const [px, py] of PIPS[n] ?? []) {
      c.beginPath(); c.arc(px * w * 0.27, cy + py * w * 0.27, size * 0.085, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}

/**
 * The patio's floor, the same mosaic the game stands on (patio.css draws this tile as an SVG):
 * blue rings at the corners, a mint star in the middle. `tile`: the size of one tile on the picture.
 */
export function floor(c: CanvasRenderingContext2D, w: number, h: number, tile = 132) {
  const t = document.createElement('canvas');
  t.width = t.height = tile;
  const g = t.getContext('2d')!;
  g.scale(tile / 80, tile / 80);
  g.fillStyle = '#f3eee1'; g.fillRect(0, 0, 80, 80);
  const dots = (fill: string, r: number, at: [number, number][]) => {
    g.fillStyle = fill;
    for (const [x, y] of at) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  };
  const corners: [number, number][] = [[0, 0], [80, 0], [0, 80], [80, 80]];
  dots('#a9c7d8', 27, corners);
  dots('#f3eee1', 17, corners);
  dots('#88cbbf', 8, corners);
  dots('#d5e6e3', 6, [[40, 0], [40, 80], [0, 40], [80, 40]]);
  g.fillStyle = '#bde3da';
  g.fill(new Path2D('M40 10C46 28 52 34 70 40C52 46 46 52 40 70C34 52 28 46 10 40C28 34 34 28 40 10Z'));
  dots('#f3eee1', 9, [[40, 40]]);
  dots('#a9c7d8', 4, [[40, 40]]);
  c.fillStyle = c.createPattern(t, 'repeat')!;
  c.fillRect(0, 0, w, h);
  // Afternoon light from the top, shade towards the edges.
  const light = c.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, 'rgba(255,244,214,.5)'); light.addColorStop(0.45, 'rgba(255,255,255,0)'); light.addColorStop(1, 'rgba(52,78,100,.26)');
  c.fillStyle = light; c.fillRect(0, 0, w, h);
  const far = Math.hypot(w, h) / 2;
  const shade = c.createRadialGradient(w / 2, h / 2, far * 0.45, w / 2, h / 2, far * 1.05);
  shade.addColorStop(0, 'rgba(28,40,52,0)'); shade.addColorStop(1, 'rgba(28,40,52,.36)');
  c.fillStyle = shade; c.fillRect(0, 0, w, h);
}

/** The wooden sign with the game's name, centred on `cx`, its top at `y`. */
export function sign(c: CanvasRenderingContext2D, cx: number, y: number, w = 580, h = 150) {
  const k = h / 150;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 20 * k; c.shadowOffsetY = 12 * k;
  rounded(c, cx - w / 2, y, w, h, 34 * k);
  const wood = c.createLinearGradient(0, y, 0, y + h);
  wood.addColorStop(0, '#b0703a'); wood.addColorStop(1, '#8a5124');
  c.fillStyle = wood; c.fill();
  c.restore();
  c.lineWidth = 6 * k; c.strokeStyle = 'rgba(255,225,170,.35)'; rounded(c, cx - w / 2 + 12 * k, y + 12 * k, w - 24 * k, h - 24 * k, 26 * k); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 ${104 * k}px ${NUM}`; c.fillStyle = 'rgba(60,28,6,.55)'; c.fillText('CAPICÚA', cx, y + 86 * k);
  c.fillStyle = '#fff3d6'; c.fillText('CAPICÚA', cx, y + 80 * k);
}

/** Wait for the game's lettering, so nothing is drawn in a fallback font. */
export async function cardFonts() {
  try {
    await Promise.all([document.fonts.load(`800 100px "Baloo 2"`), document.fonts.load(`400 100px "Caveat Brush"`), document.fonts.load(`900 40px "Nunito"`)]);
  } catch { /* drawn with what there is */ }
}

export function drawResultCard(canvas: HTMLCanvasElement, card: ResultCard) {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;

  floor(c, W, H);
  sign(c, W / 2, 60);

  // The slate in its wooden frame.
  const sx = 90, sy = 270, sw = W - 180, sh = 560;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = 30; c.shadowOffsetY = 18;
  rounded(c, sx, sy, sw, sh, 44); c.fillStyle = '#8a5124'; c.fill();
  c.restore();
  rounded(c, sx + 20, sy + 20, sw - 40, sh - 40, 28); c.fillStyle = '#25302d'; c.fill();
  c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke();

  const inner = sw - 120;
  c.fillStyle = '#ffe07d';
  c.font = `400 ${fit(c, card.title, '400', 128, CHALK, inner)}px ${CHALK}`;
  c.fillText(card.title, W / 2, sy + 112);

  const chalkLine = (y: number) => {
    c.beginPath(); c.moveTo(sx + 90, y); c.lineTo(sx + sw - 90, y);
    c.lineWidth = 4; c.strokeStyle = 'rgba(245,242,231,.32)'; c.setLineDash([18, 9]); c.stroke(); c.setLineDash([]);
  };
  chalkLine(sy + 190);

  const sides = card.sides.slice(0, 4);
  const score = (s: { score: number }) => (card.stars ? `${'★'.repeat(Math.min(5, s.score))}` || '0' : String(s.score));
  if (sides.length === 2) {
    // Two sides face to face.
    sides.forEach((s, i) => {
      const cx = W / 2 + (i === 0 ? -1 : 1) * (sw / 4 - 10);
      c.fillStyle = s.mine ? '#9ccbff' : '#ffa197';
      c.font = `400 ${fit(c, s.names, '400', 56, CHALK, sw / 2 - 90)}px ${CHALK}`;
      c.fillText(s.names, cx, sy + 250);
      c.fillStyle = '#f5f2e7';
      c.font = `800 ${card.stars ? 84 : 168}px ${NUM}`;
      c.fillText(score(s), cx, sy + 372);
    });
    c.fillStyle = 'rgba(245,242,231,.5)'; c.font = `400 64px ${CHALK}`; c.fillText('—', W / 2, sy + 366);
  } else {
    // Everyone for themselves: a list, winner on top.
    const rowH = 250 / sides.length;
    sides.forEach((s, i) => {
      const y = sy + 232 + rowH * i + rowH / 2 - 12;
      c.textAlign = 'left';
      c.fillStyle = s.mine ? '#9ccbff' : '#f5f2e7';
      const label = `${i + 1}. ${s.names}`;
      c.font = `400 ${Math.min(rowH * 0.78, fit(c, label, '400', 60, CHALK, inner - 190))}px ${CHALK}`;
      c.fillText(label, sx + 100, y);
      c.textAlign = 'right';
      c.fillStyle = '#f5f2e7'; c.font = `800 ${Math.min(rowH * 0.82, 72)}px ${NUM}`;
      c.fillText(score(s), sx + sw - 100, y);
    });
    c.textAlign = 'center';
  }
  chalkLine(sy + 468);
  c.fillStyle = 'rgba(245,242,231,.86)';
  c.font = `400 ${fit(c, card.facts, '400', 46, CHALK, inner)}px ${CHALK}`;
  c.fillText(card.facts, W / 2, sy + 508);

  // Two fichas leaning on the slate's corners.
  ficha(c, 132, 842, 104, -0.26, 6, 6);
  ficha(c, W - 132, 846, 104, 0.22, 5, 5);

  // Where to play.
  c.save();
  c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 14; c.shadowOffsetY = 9;
  rounded(c, 240, 902, W - 480, 104, 52);
  const go = c.createLinearGradient(0, 902, 0, 1006);
  go.addColorStop(0, '#3cba79'); go.addColorStop(1, '#23915a');
  c.fillStyle = go; c.fill();
  c.restore();
  c.fillStyle = '#fff';
  c.font = `900 ${fit(c, card.footer, '900', 44, LABEL, W - 560)}px ${LABEL}`;
  c.fillText(card.footer, W / 2, 956);
}

/** The picture as a file (a JPEG: the mosaic makes a PNG four times the weight). Waits for the game's lettering first. */
export async function resultCardFile(card: ResultCard): Promise<File> {
  await cardFonts();
  const canvas = document.createElement('canvas');
  drawResultCard(canvas, card);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error('no_picture');
  return new File([blob], 'capicua.jpg', { type: 'image/jpeg' });
}

/**
 * Hand the picture to the phone's share sheet (WhatsApp, etc.); where files can't be shared, save it.
 * `shared`: the sheet opened. `saved`: it went to the downloads. `cancelled`: they closed the sheet.
 */
export async function shareResultCard(card: ResultCard, text: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = await resultCardFile(card);
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'saved';
}
