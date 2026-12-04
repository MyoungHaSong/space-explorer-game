// The Moth's instruments: stores and Tide panel, Echo Core slots, the discovery log,
// key prompts, location title and discovery banners. Shared by every mode.

import { UI, rgba, panel, gauge, setFont, shadowText, logIcon, logColor, easeOutCubic, wrapText } from './draw-kit.js';
import { stats, tideDistance } from '../world/survey.js';
import { CORE_COUNT } from '../world/sector.js';
import { drawPlanet } from './planet-painter.js';

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 3 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/** Diamond slots for the four Echo Cores. */
export function drawCoreSlots(ctx, x, y, held, s, t) {
  for (let i = 0; i < CORE_COUNT; i++) {
    const cx = x + i * 24 * s, r = 8 * s;
    const have = i < held;
    ctx.save();
    ctx.translate(cx, y);
    if (have) {
      ctx.shadowColor = '#7fffe0';
      ctx.shadowBlur = 10 + 4 * Math.sin(t * 3 + i);
    }
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.75, 0); ctx.closePath();
    ctx.fillStyle = have ? '#7fffe0' : 'rgba(127,255,224,0.08)';
    ctx.fill();
    ctx.strokeStyle = have ? '#e0fff8' : 'rgba(127,255,224,0.45)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }
}

/** Top-left stores panel: fuel, hull, optional rover air, marks, day, Tide gap and cores. */
export function drawStatusPanel(ctx, survey, s, t, extra = {}) {
  const st = stats(survey);
  const x = 14 * s, y = 14 * s, w = 292 * s;
  const h = (extra.o2 !== undefined ? 206 : 178) * s;
  panel(ctx, x, y, w, h, { title: 'PALE TIDE  ·  SKIFF MOTH', titleSize: 13 * s });
  let gy = y + 50 * s;
  gauge(ctx, x + 14 * s, gy, w - 28 * s, 'FUEL', survey.fuel, st.fuelMax, '#ffb347', s, 0.25);
  gy += 30 * s;
  gauge(ctx, x + 14 * s, gy, w - 28 * s, 'HULL', survey.hull, st.hullMax, '#ff7a8a', s, 0.3);
  if (extra.o2 !== undefined) {
    gy += 30 * s;
    gauge(ctx, x + 14 * s, gy, w - 28 * s, 'ROVER O2 (s)', extra.o2, st.o2Max, '#7fd8ff', s, 0.3);
  }
  gy += 30 * s;
  setFont(ctx, 12 * s, 700);
  ctx.textAlign = 'left';
  ctx.fillStyle = UI.textDim;
  ctx.fillText('MARKS', x + 14 * s, gy);
  ctx.fillText('DAY', x + 118 * s, gy);
  ctx.fillText('TIDE GAP', x + 190 * s, gy);
  setFont(ctx, 19 * s, 700, true);
  ctx.fillStyle = UI.amber;
  ctx.fillText(`⟡${survey.credits}`, x + 14 * s, gy + 22 * s);
  ctx.fillStyle = UI.text;
  ctx.fillText(`${Math.floor(survey.day)}`, x + 118 * s, gy + 22 * s);
  const gap = Math.round(tideDistance(survey));
  ctx.fillStyle = gap < 150 ? UI.danger : gap < 350 ? '#ffb3e0' : UI.tide;
  ctx.fillText(`${gap} ly`, x + 190 * s, gy + 22 * s);
  gy += 40 * s;
  setFont(ctx, 12 * s, 700);
  ctx.fillStyle = UI.textDim;
  ctx.fillText('ECHO CORES', x + 14 * s, gy);
  drawCoreSlots(ctx, x + 120 * s, gy - 4 * s, survey.coresHeld.length, s, t);
  setFont(ctx, 13 * s, 700, true);
  ctx.fillStyle = '#7fffe0';
  ctx.fillText(`${survey.coresHeld.length}/${CORE_COUNT}`, x + 222 * s, gy);
}

/**
 * Right-hand discovery log: newest first, with icons, day stamps and rewards.
 * Long entries wrap onto a second line, so the panel (always `rows` single lines tall) shows fewer, complete entries.
 */
export function drawDiscoveryLog(ctx, survey, x, y, w, rows, s) {
  const rowH = 24 * s, wrapH = 16 * s;
  const h = 40 * s + rowH * rows;
  const narrow = w < 360 * s;
  const title = narrow ? `DISCOVERY LOG  ·  ${survey.codexPlanets.length} worlds` : `DISCOVERY LOG  ·  ${survey.codexPlanets.length} worlds surveyed`;
  panel(ctx, x, y, w, h, { title, titleSize: 13 * s });
  const maxLines = narrow ? 4 : 2;
  let used = 0;
  for (let i = 0; i < survey.log.length; i++) {
    const e = survey.log[i];
    const valueText = e.value ? `${e.value > 0 ? '+' : ''}${e.value}` : '';
    setFont(ctx, 13 * s, 700, true);
    const vw = valueText ? ctx.measureText(valueText).width + 8 * s : 0;
    setFont(ctx, 13 * s, 600);
    const textW = w - 70 * s - vw;
    let lines = wrapText(ctx, e.text, textW);
    if (lines.length > maxLines) lines = [...lines.slice(0, maxLines - 1), fitText(ctx, lines.slice(maxLines - 1).join(' '), textW)];
    // No orphan like "I)" on the last line: carry the last word of the line above down with it.
    const n = lines.length;
    if (n >= 2 && lines[n - 1].length < 5 && lines[n - 2].includes(' ')) {
      const cut = lines[n - 2].lastIndexOf(' ');
      lines.splice(n - 2, 2, lines[n - 2].slice(0, cut), `${lines[n - 2].slice(cut + 1)} ${lines[n - 1]}`);
    }
    const entryH = rowH + (lines.length - 1) * wrapH;
    if (used + entryH > rowH * rows + 1) break;
    const ry = y + 46 * s + used;
    used += entryH;
    const fresh = Math.max(0, 1 - e.age / 3);
    if (fresh > 0) {
      ctx.fillStyle = `rgba(255,196,107,${0.16 * fresh})`;
      ctx.fillRect(x + 6 * s, ry - 5 * s, w - 12 * s, entryH - 2 * s);
    }
    logIcon(ctx, e.kind, x + 18 * s, ry + 6 * s, 5.5 * s);
    setFont(ctx, 11 * s, 700, true);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = UI.textDim;
    ctx.fillText(`D${Math.floor(e.day)}`, x + 30 * s, ry + 7 * s);
    setFont(ctx, 13 * s, 700, true);
    if (valueText) {
      ctx.textAlign = 'right';
      ctx.fillStyle = e.value > 0 ? UI.amber : UI.textDim;
      ctx.fillText(valueText, x + w - 10 * s, ry + 7 * s);
    }
    setFont(ctx, 13 * s, 600);
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? logColor(e.kind) : UI.text;
    lines.forEach((line, k) => ctx.fillText(line, x + 62 * s, ry + 7 * s + k * wrapH));
    ctx.textBaseline = 'alphabetic';
  }
}

/**
 * Bottom-left key prompts; each entry is [key, action, hot]. An empty key marks a status line
 * (a small beacon instead of a key cap); hot lights the key, or turns the beacon red.
 */
export function drawPrompts(ctx, prompts, s, h) {
  let y = h - 18 * s - prompts.length * 24 * s;
  const keyWidth = (key) => {
    setFont(ctx, 13 * s, 700, true);
    return key ? ctx.measureText(key).width + 14 * s : 12 * s;
  };
  // A faint backing plate keeps the list legible over asteroids and planet labels.
  let plateW = 0;
  for (const [key, action] of prompts) {
    const kw = keyWidth(key);
    setFont(ctx, 14 * s, 600);
    plateW = Math.max(plateW, kw + 8 * s + ctx.measureText(action).width);
  }
  panel(ctx, 8 * s, y - 8 * s, plateW + 24 * s, prompts.length * 24 * s + 12 * s, { corner: 8, fill: 'rgba(6,9,24,0.55)', edge: 'rgba(255,196,107,0.16)' });
  for (const [key, action, hot] of prompts) {
    const kw = keyWidth(key);
    ctx.textBaseline = 'middle';
    if (key) {
      panel(ctx, 16 * s, y, kw, 20 * s, { corner: 4, fill: hot ? 'rgba(255,196,107,0.3)' : 'rgba(10,14,34,0.8)', edge: hot ? UI.amber : UI.panelEdge });
      setFont(ctx, 13 * s, 700, true);
      ctx.fillStyle = hot ? '#fff' : UI.amber;
      ctx.textAlign = 'center';
      ctx.fillText(key, 16 * s + kw / 2, y + 10.5 * s);
    } else {
      ctx.fillStyle = hot ? UI.danger : UI.amber;
      ctx.beginPath();
      ctx.arc(16 * s + kw / 2, y + 10.5 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    setFont(ctx, 14 * s, 600);
    ctx.textAlign = 'left';
    shadowText(ctx, action, 16 * s + kw + 8 * s, y + 10.5 * s, hot ? '#fff' : UI.text);
    ctx.textBaseline = 'alphabetic';
    y += 24 * s;
  }
}

/** Centered location title at the top of the screen. */
export function drawLocationTitle(ctx, title, subtitle, w, s) {
  // A soft dark pool under the title so it reads over a bright nebula or a lava field.
  const pool = ctx.createRadialGradient(w / 2, 38 * s, 0, w / 2, 38 * s, 190 * s);
  pool.addColorStop(0, 'rgba(4,6,16,0.55)');
  pool.addColorStop(1, 'rgba(4,6,16,0)');
  ctx.save();
  ctx.fillStyle = pool;
  ctx.translate(w / 2, 38 * s);
  ctx.scale(1, 0.32);
  ctx.translate(-w / 2, -38 * s);
  ctx.fillRect(w / 2 - 190 * s, 38 * s - 190 * s, 380 * s, 380 * s);
  ctx.restore();
  ctx.textAlign = 'center';
  setFont(ctx, 22 * s, 700);
  shadowText(ctx, title, w / 2, 34 * s, UI.text, 10);
  if (subtitle) {
    setFont(ctx, 13 * s, 600);
    shadowText(ctx, subtitle, w / 2, 54 * s, UI.textDim, 8);
  }
}

/**
 * The next step of the survey on a plate under the stores panel (x, y, width w): a NEXT tag and
 * the step wrapped to three lines at most. objective = { text, urgent }.
 */
export function drawObjective(ctx, objective, x, y, w, s, t) {
  const color = objective.urgent ? UI.danger : '#7fffe0';
  const tag = 44 * s;
  setFont(ctx, 13 * s, 700);
  const lines = wrapText(ctx, objective.text, w - tag - 26 * s).slice(0, 3);
  const ph = (14 + lines.length * 17) * s;
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,28,0.78)';
  ctx.strokeStyle = rgba(objective.urgent ? [255, 110, 110] : [127, 255, 224], 0.45 + 0.2 * Math.sin(t * 2.5));
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, ph, 5 * s);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 7 * s, y + 7 * s, tag, 18 * s, 3 * s);
  ctx.fill();
  setFont(ctx, 11 * s, 800);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0a0c1e';
  ctx.fillText('NEXT', x + 7 * s + tag / 2, y + 20 * s);
  setFont(ctx, 13 * s, 700);
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  lines.forEach((l, i) => ctx.fillText(l, x + tag + 16 * s, y + 21 * s + i * 17 * s));
  ctx.restore();
}

/**
 * A sliding discovery banner above the bottom edge; toast = { title, text, color, t, life }.
 * at = { cx, bottom, width } moves it off the screen's bottom centre when a screen keeps buttons there.
 */
export function drawToast(ctx, toast, w, h, s, at = {}) {
  if (!toast) return;
  const k = toast.t / toast.life;
  const appear = easeOutCubic(Math.min(1, toast.t * 3));
  const fade = k > 0.85 ? 1 - (k - 0.85) / 0.15 : 1;
  const bw = Math.min(560 * s, at.width ?? w - 760 * s), bh = (toast.text ? 74 : 50) * s;
  const cx = at.cx ?? w / 2;
  const x = cx - bw / 2, y = h - bh - (at.bottom ?? 26 * s) + (1 - appear) * 30 * s;
  ctx.save();
  ctx.globalAlpha = fade * appear;
  panel(ctx, x, y, bw, bh, { fill: 'rgba(8,12,30,0.88)', edge: toast.color, corner: 12 });
  const sweep = (toast.t * 1.6) % 1.6;
  if (sweep < 1) {
    const g = ctx.createLinearGradient(x + bw * sweep - 80, 0, x + bw * sweep + 80, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, bw, bh);
  }
  // A surveyed world's portrait sits at the banner's left, ringed in the banner's colour.
  let tcx = cx, room = bw - 30 * s;
  if (toast.planet) {
    const pr = bh * 0.34, px = x + 18 * s + pr, py = y + bh / 2;
    drawPlanet(ctx, toast.planet, px, py, pr * (toast.planet.rings ? 0.66 : 1), -0.6);
    ctx.strokeStyle = toast.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, pr + 5 * s, -Math.PI / 2, -Math.PI / 2 + Math.min(1, toast.t * 1.5) * Math.PI * 2);
    ctx.stroke();
    tcx = cx + pr + 10 * s;
    room = bw - 2 * pr - 50 * s;
  }
  // What the find paid, as a badge on the banner's right edge that pops in after the title.
  if (toast.reward) {
    setFont(ctx, 17 * s, 800);
    const rw = ctx.measureText(toast.reward).width + 22 * s, rh = 30 * s;
    const pop = easeOutCubic((toast.t - 0.25) * 3);
    const rx = x + bw - rw * 0.55, ry = y - rh * 0.35;
    ctx.save();
    ctx.translate(rx + rw / 2, ry + rh / 2);
    ctx.scale(0.6 + pop * 0.4, 0.6 + pop * 0.4);
    ctx.globalAlpha *= pop;
    panel(ctx, -rw / 2, -rh / 2, rw, rh, { fill: 'rgba(40,26,8,0.95)', edge: UI.amber, corner: 8 });
    ctx.textAlign = 'center';
    shadowText(ctx, toast.reward, 0, 6 * s, UI.amber, 8);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  setFont(ctx, 20 * s, 800);
  shadowText(ctx, fitText(ctx, toast.title, room), tcx, y + 30 * s, toast.color, 10);
  if (toast.text) {
    setFont(ctx, 14 * s, 600);
    ctx.fillStyle = UI.text;
    ctx.fillText(fitText(ctx, toast.text, room), tcx, y + 56 * s);
  }
  ctx.restore();
}

export function updateToast(toast, dt) {
  if (!toast) return null;
  toast.t += dt;
  return toast.t >= toast.life ? null : toast;
}

export function makeToast(title, text, color = UI.amber, life = 4, planet = null, reward = null) {
  return { title, text, color, t: 0, life, planet, reward };
}

/** Ages log entries so fresh ones glow briefly. */
export function ageLog(survey, dt) {
  for (const e of survey.log) e.age += dt;
}
