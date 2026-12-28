// The picture chat apps show next to a link to the game (public/og.jpg, 1200×630). Drawn with the
// same pieces as the result picture; this file only runs in the preview gallery (preview.html?s=og).
// To change the picture: change it here, open that page and save the canvas over public/og.jpg
// (as a JPEG, so it stays light enough for WhatsApp to show).
import { CHALK, LABEL, ficha, fit, floor, rounded, sign } from '../lib/resultCard';

export const OG_W = 1200;
export const OG_H = 630;

export function drawOgImage(canvas: HTMLCanvasElement) {
  canvas.width = OG_W;
  canvas.height = OG_H;
  const c = canvas.getContext('2d')!;
  floor(c, OG_W, OG_H, 120);

  // Chat apps crop the sides to a square in some views: everything that matters sits in the middle 630 px.
  const cx = OG_W / 2;
  sign(c, cx, 44, 520, 134);

  // The slate: what it is, in chalk.
  const sx = cx - 300, sy = 214, sw = 600, sh = 236;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = 26; c.shadowOffsetY = 14;
  rounded(c, sx, sy, sw, sh, 34); c.fillStyle = '#8a5124'; c.fill();
  c.restore();
  rounded(c, sx + 16, sy + 16, sw - 32, sh - 32, 22); c.fillStyle = '#25302d'; c.fill();
  c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#ffe07d';
  const big = 'Dominó dominicano';
  c.font = `400 ${fit(c, big, '400', 92, CHALK, sw - 90)}px ${CHALK}`;
  c.fillText(big, cx, sy + 92);
  c.fillStyle = 'rgba(245,242,231,.92)';
  const small = 'con tus panas · gratis';
  c.font = `400 ${fit(c, small, '400', 50, CHALK, sw - 110)}px ${CHALK}`;
  c.fillText(small, cx, sy + 164);

  // Fichas on the floor, either side (the ones the square crop loses are only decoration).
  ficha(c, cx - 372, 372, 92, -0.3, 6, 6);
  ficha(c, cx + 372, 368, 92, 0.26, 5, 5);
  ficha(c, 118, 150, 84, 0.5, 3, 4);
  ficha(c, OG_W - 124, 470, 84, -0.42, 2, 6);
  ficha(c, 150, 500, 78, -0.16, 1, 1);
  ficha(c, OG_W - 150, 132, 78, 0.12, 4, 0);

  // Where to play.
  const pw = 470, ph = 92, py = 492;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 14; c.shadowOffsetY = 9;
  rounded(c, cx - pw / 2, py, pw, ph, ph / 2);
  const go = c.createLinearGradient(0, py, 0, py + ph);
  go.addColorStop(0, '#3cba79'); go.addColorStop(1, '#23915a');
  c.fillStyle = go; c.fill();
  c.restore();
  c.fillStyle = '#fff';
  c.font = `900 46px ${LABEL}`;
  c.fillText('Juega en capicua.fun', cx, py + ph / 2 + 2);
}
