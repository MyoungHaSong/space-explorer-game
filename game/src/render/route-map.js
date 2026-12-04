// The whole Reach in miniature, used by the codex (the survey so far) and the ending (the route flown):
// the Tide's reach, every star (charted ones bright), the cores found or located, the route and the Gate.

import { drawGate } from './planet-painter.js';
import { UI, setFont, panel } from './draw-kit.js';
import { SECTOR_W, SECTOR_H, tideFrontX, STAR_CLASSES } from '../world/sector.js';

/** Draws the Reach map in a titled panel at (x, y, w, h); the sector keeps its shape, centred under the title row. */
export function drawRouteMap(ctx, survey, x, y, w, h, s, t, title) {
  const top = 30 * s, pad = 8 * s;
  const k = Math.min((w - pad * 2) / SECTOR_W, (h - top - pad) / SECTOR_H);
  const mw = SECTOR_W * k, mh = SECTOR_H * k;
  const ox = x + (w - mw) / 2, oy = y + top + (h - top - pad - mh) / 2;
  const { stars, cores, gateId } = survey.sector;
  panel(ctx, x, y, w, h, { title, titleSize: 12 * s });
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, w - 2, h - 2);
  ctx.clip();
  const front = tideFrontX(survey.day);
  if (front > 0) {
    const fx = ox + Math.min(mw, front * k);
    const g = ctx.createLinearGradient(x, 0, fx, 0);
    g.addColorStop(0, 'rgba(233,226,255,0.32)');
    g.addColorStop(1, 'rgba(233,226,255,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, fx - x, h);
    ctx.strokeStyle = 'rgba(240,235,255,0.8)';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    for (let yy = 0; yy <= h; yy += 6 * s) ctx.lineTo(fx + Math.sin(yy * 0.08 + t * 2) * 3 * s, y + yy);
    ctx.stroke();
    setFont(ctx, 11 * s, 700);
    ctx.textAlign = 'right';
    ctx.fillStyle = UI.tide;
    if (fx - x > 90 * s) ctx.fillText('PALE TIDE', fx - 8 * s, y + h - 10 * s);
  }
  for (const star of stars) {
    if (star.special === 'gate') continue;
    const charted = star.known >= 1;
    const c = STAR_CLASSES[star.cls].color;
    ctx.fillStyle = `rgba(${c.join(',')},${charted ? 0.9 : 0.3})`;
    ctx.beginPath();
    ctx.arc(ox + star.x * k, oy + star.y * k, (charted ? 2.4 : 1.6) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const core of cores) {
    const star = stars[core.starId];
    if (!core.found && !core.pinpointed) continue;
    const cx = ox + star.x * k, cy = oy + star.y * k - 9 * s, r = 4.5 * s;
    ctx.fillStyle = core.found ? '#7fffe0' : 'rgba(127,255,224,0.35)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.7, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.7, cy);
    ctx.closePath();
    ctx.fill();
  }
  const pts = survey.route.map((id) => [ox + stars[id].x * k, oy + stars[id].y * k]);
  ctx.strokeStyle = 'rgba(255,196,107,0.3)';
  ctx.lineWidth = 6 * s;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.stroke();
  ctx.strokeStyle = UI.amber;
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.fillStyle = UI.amber;
  for (const [px, py] of pts) {
    ctx.beginPath();
    ctx.arc(px, py, 3.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  const gate = stars[gateId];
  drawGate(ctx, ox + gate.x * k, oy + gate.y * k, 10 * s, t, survey.ending?.kind === 'victory');
  setFont(ctx, 11 * s, 700);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7fffe0';
  ctx.fillText('CHOIR GATE', ox + gate.x * k - 14 * s, oy + gate.y * k + 4 * s);
  // Labels sit under their dots with a dark rim, so the route line never runs through them.
  const label = (text, lx, ly, align) => {
    ctx.textAlign = align;
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = 'rgba(6,10,24,0.9)';
    ctx.strokeText(text, lx, ly);
    ctx.fillStyle = UI.amber;
    ctx.fillText(text, lx, ly);
  };
  const [sx, sy] = pts[0];
  label('LAUNCH', sx, sy + 16 * s, 'center');
  if (!survey.ending && pts.length > 1) {
    // Mid-survey: where the Moth stands now, with a pulsing ring.
    const [mx, my] = pts[pts.length - 1];
    ctx.strokeStyle = `rgba(255,196,107,${0.5 + 0.4 * Math.sin(t * 3)})`;
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.arc(mx, my, 8 * s, 0, Math.PI * 2);
    ctx.stroke();
    label('MOTH', mx + 11 * s, my + 4 * s, 'left');
  }
  setFont(ctx, 11 * s, 600);
  ctx.textAlign = 'right';
  ctx.fillStyle = UI.textDim;
  ctx.fillText(`${survey.route.length - 1} jumps · ${stars.filter((st) => st.known >= 1).length}/${stars.length} stars charted`, x + w - 10 * s, y + 20 * s);
  ctx.restore();
}
