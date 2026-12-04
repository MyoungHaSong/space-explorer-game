// The codex: every surveyed world with its portrait and features, the Choir inscriptions
// read so far, and the Echo Cores' status.

import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawPlanet } from '../render/planet-painter.js';
import { drawCoreSlots, ageLog } from '../render/hud.js';
import { drawRouteMap } from '../render/route-map.js';
import { UI, setFont, shadowText, panel, wrapText } from '../render/draw-kit.js';
import { PLANET_KINDS, FEATURES } from '../world/planets.js';
import { CHOIR_FRAGMENTS } from '../world/lore.js';
import { fieldNote } from '../world/field-notes.js';
import { CORE_COUNT, tideFrontX } from '../world/sector.js';
import { currentStar, tideDistance } from '../world/survey.js';

export function createCodexMode(game, opts) {
  const survey = game.survey;
  const mode = { name: 'codex', time: 0, page: 0, backdrop: createBackdrop(survey.seed + 7, { palette: [[60, 40, 120], [30, 80, 120]] }) };

  const planetById = (id) => {
    const [sid, idx] = id.split('-').map(Number);
    return survey.sector.stars[sid].planets[idx];
  };

  mode.update = (dt) => {
    mode.time += dt;
    ageLog(survey, dt);
    const input = game.input;
    const pages = Math.max(1, Math.ceil(survey.codexPlanets.length / 9));
    if (input.hit('ArrowRight', 'd') || input.mouse.wheel > 0) mode.page = Math.min(pages - 1, mode.page + 1);
    if (input.hit('ArrowLeft', 'a') || input.mouse.wheel < 0) mode.page = Math.max(0, mode.page - 1);
    if (input.hit('c', 'Escape', 'Tab') && opts.returnTo) game.setMode(opts.returnTo.name, { resume: opts.returnTo });
  };

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    drawBackdrop(ctx, mode.backdrop, 0, 0, w, h, mode.time);
    setFont(ctx, 26 * s, 800);
    ctx.textAlign = 'left';
    shadowText(ctx, 'SURVEY CODEX', 24 * s, 44 * s, UI.amber, 10);
    setFont(ctx, 14 * s, 600);
    const st = survey.stats;
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    shadowText(ctx, `${plural(survey.codexPlanets.length, 'world')} surveyed · ${plural(st.samples, 'sample')} · ${plural(st.jumps, 'jump')} · ${plural(survey.fragments.length, 'inscription')} · day ${Math.floor(survey.day)}`, 24 * s, 66 * s, UI.textDim);

    const gx = 24 * s, gy = 86 * s, gw = w * 0.64, cols = 3;
    const cw = (gw - (cols - 1) * 12 * s) / cols, ch = (h - gy - 50 * s - 24 * s) / 3;
    const ids = survey.codexPlanets.slice(mode.page * 9, mode.page * 9 + 9);
    if (ids.length === 0) {
      panel(ctx, gx, gy, gw, 120 * s);
      setFont(ctx, 16 * s, 600);
      ctx.fillStyle = UI.text;
      ctx.fillText('No worlds surveyed yet. Hold E near a world to scan it.', gx + 20 * s, gy + 64 * s);
    }
    ids.forEach((id, i) => {
      const x = gx + (i % cols) * (cw + 12 * s), y = gy + Math.floor(i / cols) * (ch + 12 * s);
      drawWorldCard(ctx, planetById(id), x, y, cw, ch, s);
    });
    const pages = Math.max(1, Math.ceil(survey.codexPlanets.length / 9));
    setFont(ctx, 13 * s, 600);
    ctx.fillStyle = UI.textDim;
    ctx.fillText(`Page ${mode.page + 1}/${pages} · ←/→ or wheel to turn · C or Esc to close`, gx, h - 24 * s);

    // Right column: cores and inscriptions.
    const rx = gx + gw + 18 * s, rw = w - rx - 24 * s;
    panel(ctx, rx, gy, rw, 90 * s, { title: 'ECHO CORES', titleSize: 13 * s, edge: '#7fffe0' });
    drawCoreSlots(ctx, rx + 26 * s, gy + 58 * s, survey.coresHeld.length, s * 1.3, mode.time);
    setFont(ctx, 14 * s, 700);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7fffe0';
    const located = survey.sector.cores.filter((c) => c.pinpointed && !c.found).length;
    ctx.fillText(`${survey.coresHeld.length}/${CORE_COUNT} aboard · ${located} located`, rx + 140 * s, gy + 63 * s);

    const oy = gy + 102 * s;
    drawOrders(ctx, survey, rx, oy, rw, s);

    // The Reach so far, at the foot of the column: route, Tide, cores and Gate in one glance.
    const mapH = 192 * s;
    const mapY = h - 50 * s - mapH;
    drawRouteMap(ctx, survey, rx, mapY, rw, mapH, s, mode.time, 'THE REACH SO FAR');

    const iy = oy + ORDERS_H * s + 12 * s;
    const ib = mapY - 12 * s;
    panel(ctx, rx, iy, rw, ib - iy, { title: 'CHOIR INSCRIPTIONS', titleSize: 13 * s, edge: UI.violet, titleColor: UI.violet });
    let y = iy + 50 * s;
    if (survey.fragments.length === 0) {
      setFont(ctx, 13 * s, 600);
      ctx.fillStyle = UI.textDim;
      wrapText(ctx, 'Choir ruins on surveyed worlds hold inscriptions. Each one also locates an Echo Core.', rw - 28 * s).forEach((l) => {
        ctx.fillText(l, rx + 14 * s, y);
        y += 18 * s;
      });
    }
    for (const title of survey.fragments.slice().reverse()) {
      const frag = CHOIR_FRAGMENTS.find((f) => f.title === title);
      if (!frag || y > ib - 30 * s) break;
      setFont(ctx, 14 * s, 700);
      ctx.fillStyle = UI.violet;
      ctx.fillText(frag.title, rx + 14 * s, y);
      y += 19 * s;
      setFont(ctx, 13 * s, 500);
      ctx.fillStyle = '#e6e0ff';
      for (const l of wrapText(ctx, frag.text, rw - 28 * s)) {
        ctx.fillText(l, rx + 14 * s, y);
        y += 17 * s;
      }
      y += 10 * s;
    }
    // The verses still unread, as empty slots: the codex shows how much of the Choir's song is left to find.
    // When the panel runs out of room the last slot that fits stands for every verse after it.
    const unread = CHOIR_FRAGMENTS.length - survey.fragments.length;
    const fit = Math.max(0, Math.floor((ib - 20 * s - y) / (40 * s)) + 1);
    for (let i = 0; i < Math.min(unread, fit); i++) {
      const first = survey.fragments.length + i + 1;
      const label = i === fit - 1 && unread > fit
        ? `Verses ${first}-${CHOIR_FRAGMENTS.length} unread · wait in Choir ruins`
        : `Verse ${first} unread · waits in Choir ruins`;
      ctx.strokeStyle = 'rgba(201,178,255,0.35)';
      ctx.setLineDash([4 * s, 4 * s]);
      ctx.strokeRect(rx + 14 * s, y - 14 * s, rw - 28 * s, 30 * s);
      ctx.setLineDash([]);
      setFont(ctx, 13 * s, 600);
      ctx.fillStyle = 'rgba(201,178,255,0.6)';
      ctx.fillText(label, rx + 26 * s, y + 5 * s);
      y += 40 * s;
    }
  };

  return mode;
}

const ORDERS_H = 176;

/** The run's goal and how it is lost, with where the Moth stands on each: the three survey orders. */
function drawOrders(ctx, survey, x, y, w, s) {
  panel(ctx, x, y, w, ORDERS_H * s, { title: 'SURVEY ORDERS', titleSize: 13 * s });
  const here = currentStar(survey);
  const gate = survey.sector.stars[survey.sector.gateId];
  const gateLy = Math.round(Math.hypot(gate.x - here.x, gate.y - here.y));
  const gap = Math.round(tideDistance(survey));
  const gain = Math.round(tideFrontX(survey.day + 1) - tideFrontX(survey.day));
  const held = survey.coresHeld.length;
  const orders = [
    { mark: held >= CORE_COUNT, color: '#7fffe0', head: `Recover ${CORE_COUNT} Echo Cores`, state: `${held}/${CORE_COUNT}` },
    { mark: survey.starId === gate.id, color: UI.violet, head: 'Sound them at the Choir Gate', state: `${gateLy} ly east` },
    { mark: false, color: gap < 150 ? UI.danger : UI.tide, head: 'Stay ahead of the Pale Tide', state: `gap ${gap} ly` },
  ];
  let ly = y + 50 * s;
  for (const o of orders) {
    ctx.strokeStyle = o.color;
    ctx.lineWidth = 1.5 * s;
    ctx.strokeRect(x + 14 * s, ly - 11 * s, 11 * s, 11 * s);
    if (o.mark) {
      ctx.fillStyle = o.color;
      ctx.fillRect(x + 16.5 * s, ly - 8.5 * s, 6 * s, 6 * s);
    }
    setFont(ctx, 14 * s, 700);
    ctx.textAlign = 'left';
    ctx.fillStyle = UI.text;
    ctx.fillText(o.head, x + 34 * s, ly);
    setFont(ctx, 13 * s, 700, true);
    ctx.textAlign = 'right';
    ctx.fillStyle = o.color;
    ctx.fillText(o.state, x + w - 14 * s, ly);
    ly += 26 * s;
  }
  ctx.textAlign = 'left';
  setFont(ctx, 12 * s, 600);
  ctx.fillStyle = UI.textDim;
  const rules = `The Tide gains ${gain} ly a day and faster after. The survey ends if it reaches the Moth, the hull breaks, or the fuel runs dry far from any source.`;
  for (const l of wrapText(ctx, rules, w - 28 * s).slice(0, 3)) {
    ctx.fillText(l, x + 14 * s, ly);
    ly += 16 * s;
  }
}

const FEATURE_COLORS = { core: '#7fffe0', ruins: UI.violet, life: '#9dffcf', minerals: '#ffd38a', volatiles: '#9fd8ff', probe: '#ffb38a', storms: '#ff8a7a', vents: '#ff8a7a', deuterium: '#ffcf9a' };

/** One codex card: portrait, name, kind, home star, then every feature with whether its site was surveyed. */
function drawWorldCard(ctx, p, x, y, cw, ch, s) {
  const core = p.features.includes('core');
  panel(ctx, x, y, cw, ch, { edge: core ? '#7fffe0' : undefined });
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 2, cw - 4, ch - 4);
  ctx.clip();
  // A ringed world is drawn at two thirds so its rings (about twice its radius) stay between the card edge and its name.
  const full = Math.min(ch * 0.22, cw * 0.13, 34 * s);
  const pr = full * (p.rings ? 0.66 : 1);
  const px = x + 16 * s + full, py = y + 14 * s + full;
  drawPlanet(ctx, p, px, py, pr, -0.6);
  const tx = px + full + 16 * s, tw = x + cw - tx - 10 * s;
  ctx.textAlign = 'left';
  setFont(ctx, 15 * s, 700);
  ctx.fillStyle = core ? '#7fffe0' : UI.text;
  const nameLines = wrapText(ctx, p.name, tw).slice(0, 2);
  nameLines.forEach((l, k) => ctx.fillText(l, tx, y + 26 * s + k * 17 * s));
  let ly = y + 26 * s + nameLines.length * 17 * s;
  setFont(ctx, 12 * s, 700);
  ctx.fillStyle = UI.amber;
  ctx.fillText(PLANET_KINDS[p.kind].label, tx, ly);
  ly = Math.max(ly + 22 * s, py + full + 22 * s);
  setFont(ctx, 12 * s, 600);
  for (const f of p.features) {
    const site = FEATURES[f].site;
    const done = site && p.sitesTaken.some((t) => t.startsWith(`${site}-`));
    for (const [k, l] of wrapText(ctx, FEATURES[f].label + (done ? '  ✓' : ''), cw - 40 * s).entries()) {
      if (ly > y + ch - 8 * s) break;
      if (k === 0) {
        ctx.fillStyle = FEATURE_COLORS[f] ?? UI.textDim;
        ctx.beginPath();
        ctx.arc(x + 20 * s, ly - 4 * s, 3.5 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = done ? UI.text : UI.textDim;
      ctx.fillText(l, x + 30 * s, ly);
      ly += 16 * s;
    }
  }
  ly += 8 * s;
  setFont(ctx, 12 * s, 500);
  ctx.font = `italic ${ctx.font}`;
  ctx.fillStyle = '#c9cfe8';
  for (const l of wrapText(ctx, fieldNote(p), cw - 32 * s)) {
    if (ly > y + ch - 10 * s) break;
    ctx.fillText(l, x + 16 * s, ly);
    ly += 15 * s;
  }
  ctx.restore();
}
