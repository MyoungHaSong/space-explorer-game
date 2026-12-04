// A comet: a bright nucleus in a soft coma, a broad curved dust tail and a straight, narrow
// blue ion tail, both pointing away from the star; and the faint ellipse of its path.

import { rgba } from './draw-kit.js';
import { cometOrbitPoint } from '../world/comets.js';

/**
 * Draws the comet at screen (x, y) with its tails along `away` (radians, from the star outward),
 * `len` long in pixels and `r` the coma radius in pixels.
 */
export function drawComet(ctx, x, y, away, len, r, t, scanned) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.rotate(away);

  // Dust tail: wide, warm, curving back along the orbit, built from soft overlapping puffs.
  for (let i = 30; i >= 1; i--) {
    const k = i / 30;
    const px = len * k;
    const py = len * 0.2 * k * k;
    const pr = r * (1.4 + k * 8) + len * 0.05 * k;
    const g = ctx.createRadialGradient(px, py, 0, px, py, pr);
    const a = 0.34 * (1 - k * 0.9);
    g.addColorStop(0, rgba([255, 226, 180], a));
    g.addColorStop(1, rgba([255, 200, 150], 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // The dust tail's bright inner edge, curving with it.
  const edge = ctx.createLinearGradient(0, 0, len, 0);
  edge.addColorStop(0, 'rgba(255,240,210,0.6)');
  edge.addColorStop(1, 'rgba(255,220,170,0)');
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1.5, r * 0.5);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, 0, len * 0.9, len * 0.2 * 0.81);
  ctx.stroke();

  // Ion tail: straight, thin and blue, with streamers that flicker.
  const ion = ctx.createLinearGradient(0, 0, len * 1.15, 0);
  ion.addColorStop(0, 'rgba(150,215,255,0.4)');
  ion.addColorStop(1, 'rgba(110,170,255,0)');
  ctx.fillStyle = ion;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.5);
  ctx.lineTo(len * 1.15, -r * 1.6);
  ctx.lineTo(len * 1.15, r * 0.6);
  ctx.lineTo(0, r * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(170,225,255,0.22)';
  ctx.lineWidth = 1;
  for (let k = 0; k < 3; k++) {
    const sway = Math.sin(t * 1.3 + k * 2.1) * r * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, sway - r * 0.4 * k, len * (0.8 + k * 0.12), sway * 1.6 - r * 0.5 * k);
    ctx.stroke();
  }

  // Coma and nucleus.
  const coma = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.6);
  coma.addColorStop(0, 'rgba(255,255,250,0.95)');
  coma.addColorStop(0.18, scanned ? 'rgba(170,255,230,0.7)' : 'rgba(200,240,255,0.7)');
  coma.addColorStop(1, 'rgba(120,190,255,0)');
  ctx.fillStyle = coma;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The comet's path: a faint dotted ellipse through the system. */
export function drawCometOrbit(ctx, comet, toScreen) {
  ctx.save();
  ctx.strokeStyle = 'rgba(160,210,255,0.16)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 7]);
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const [sx, sy] = toScreen(...cometOrbitPoint(comet, (i / 120) * Math.PI * 2));
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  ctx.restore();
}
