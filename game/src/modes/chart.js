// The star chart: route planning across the Reach. Drive range, fuel and days per jump,
// the advancing Pale Tide, dust murk, outposts, resonance bearings and pinpointed Echo Cores.

import { fbm2, dist } from '../core/random.js';
import { STAR_CLASSES, SECTOR_W, SECTOR_H, tideFrontX, inMurk } from '../world/sector.js';
import { depthPay } from '../world/planets.js';
import { stats, currentStar, jumpBlocker, jumpPreview, performJump, checkEndings, nextObjective, plotCourse } from '../world/survey.js';
import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawStatusPanel, drawDiscoveryLog, drawObjective, drawToast, updateToast, makeToast, ageLog } from '../render/hud.js';
import { UI, rgba, mixColor, setFont, shadowText, panel, button } from '../render/draw-kit.js';

export function createChartMode(game, opts = {}) {
  const survey = game.survey;
  const sector = survey.sector;
  const returnTo = opts.returnTo ?? null;
  const mode = {
    name: 'chart',
    time: 0,
    hover: null,
    selected: opts.selectId !== undefined ? sector.stars[opts.selectId] : null,
    warp: null,
    toast: null,
    backdrop: createBackdrop(sector.seed, { palette: [[70, 50, 150], [30, 110, 150], [170, 80, 170]] }),
  };

  const layout = () => {
    const { w, h, s } = game;
    const x0 = 322 * s, y0 = 70 * s, x1 = w - 16 * s, y1 = h - 16 * s;
    const k = Math.min((x1 - x0) / SECTOR_W, (y1 - y0) / SECTOR_H);
    const ox = x0 + ((x1 - x0) - SECTOR_W * k) / 2, oy = y0 + ((y1 - y0) - SECTOR_H * k) / 2;
    return { k, ox, oy, toScreen: (x, y) => [ox + x * k, oy + y * k] };
  };

  /**
   * Where the plotted course leads: the nearest located Echo Core still out there, or the Choir Gate
   * once all four are aboard. Null while no core has been located.
   */
  const courseGoal = () => {
    const here = currentStar(survey);
    if (survey.coresHeld.length >= 4) return sector.stars[sector.gateId];
    const marked = sector.cores.filter((c) => c.pinpointed && !c.found && c.starId !== here.id).map((c) => sector.stars[c.starId]);
    marked.sort((a, b) => dist(here.x, here.y, a.x, a.y) - dist(here.x, here.y, b.x, b.y));
    return marked[0] ?? null;
  };
  const course = () => {
    const goal = courseGoal();
    return goal && goal !== currentStar(survey) ? plotCourse(survey, goal) : null;
  };

  const inWell = () => {
    if (!returnTo || returnTo.name !== 'flight') return false;
    return Math.hypot(returnTo.ship.x, returnTo.ship.y) <= returnTo.star.wellRadius;
  };

  function engage(target) {
    const blocker = jumpBlocker(survey, target);
    if (blocker) {
      mode.toast = makeToast('CANNOT JUMP', blocker, UI.danger, 2.5);
      game.audio.alarm();
      return;
    }
    if (inWell()) {
      mode.toast = makeToast('INSIDE THE JUMP LIMIT', 'Fly out past the dashed ring before engaging the drive', UI.danger, 3);
      game.audio.alarm();
      return;
    }
    mode.warp = { t: 0, target };
    game.audio.jump();
  }

  mode.update = (dt) => {
    mode.time += dt;
    const input = game.input;
    const { toScreen } = layout();
    if (mode.warp) {
      mode.warp.t += dt;
      if (mode.warp.t > 1.1) {
        performJump(survey, mode.warp.target);
        if (checkEndings(survey)) game.setMode('ending');
        else game.setMode('flight', { arrival: 'jump' });
      }
      return;
    }
    mode.hover = null;
    let best = 16 * game.s;
    for (const star of sector.stars) {
      if (star.known < 1 && star.special !== 'gate') continue;
      const [sx, sy] = toScreen(star.x, star.y);
      const d = dist(sx, sy, input.mouse.x, input.mouse.y);
      if (d < best) { best = d; mode.hover = star; }
    }
    if (input.mouse.clicked && mode.hover) {
      mode.selected = mode.hover;
      game.audio.click();
    }
    if (input.hit('f')) {
      const c = course();
      if (c) {
        mode.selected = c.hops[0];
        game.audio.click();
      }
    }
    if (input.hit('Enter', 'j') && mode.selected) engage(mode.selected);
    if (input.hit('m', 'Tab', 'Escape') && returnTo) {
      game.setMode(returnTo.name, { resume: returnTo });
      return;
    }
    mode.toast = updateToast(mode.toast, dt);
    ageLog(survey, dt);
  };

  /** The Tide's mist: a tile of soft noise painted once and stretched over the swallowed region. */
  function tideMist() {
    if (mode.mist) return mode.mist;
    const mw = 160, mh = 240;
    const c = document.createElement('canvas');
    c.width = mw;
    c.height = mh;
    const mctx = c.getContext('2d');
    const img = mctx.createImageData(mw, mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        // Cross-faded with its copy one tile to the left, so drifting tiles join without a seam.
        const f = x / mw;
        // (Both samples sit 40 noise cells in, clear of the origin.)
        const v = fbm2(31, x / 34 + 40, y / 34, 4) * (1 - f) + fbm2(31, (x - mw) / 34 + 40, y / 34, 4) * f;
        const o = (y * mw + x) * 4;
        img.data[o] = 200;
        img.data[o + 1] = 190;
        img.data[o + 2] = 245;
        img.data[o + 3] = Math.max(0, Math.min(255, (v - 0.42) * 520));
      }
    }
    mctx.putImageData(img, 0, 0);
    mode.mist = c;
    return c;
  }

  /**
   * The Tide is painted on a layer of its own whose top and bottom fade out, so it reads as a
   * front of fog rolling across the Reach rather than a box laid over the chart.
   */
  function drawTide(ctx, L) {
    const front = tideFrontX(survey.day);
    if (front <= -200) return;
    const cv = ctx.canvas;
    if (!mode.tideLayer || mode.tideLayer.width !== cv.width || mode.tideLayer.height !== cv.height) {
      mode.tideLayer = document.createElement('canvas');
      mode.tideLayer.width = cv.width;
      mode.tideLayer.height = cv.height;
    }
    const tc = mode.tideLayer.getContext('2d');
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.clearRect(0, 0, cv.width, cv.height);
    tc.setTransform(ctx.getTransform());
    paintTide(tc, L, front);
    const top = L.oy, bottom = L.oy + SECTOR_H * L.k, feather = 70 * game.s;
    const fade = tc.createLinearGradient(0, top, 0, bottom);
    const f = feather / (bottom - top);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(f, 'rgba(0,0,0,1)');
    fade.addColorStop(1 - f, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    tc.globalCompositeOperation = 'destination-in';
    tc.fillStyle = fade;
    tc.fillRect(L.ox - 40, top - 20, SECTOR_W * L.k + 80, bottom - top + 40);
    tc.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(mode.tideLayer, 0, 0);
    ctx.restore();
    const [lx, ly] = [L.ox + front * L.k + 8, L.oy + 26];
    if (lx > 330 * game.s) {
      setFont(ctx, 13 * game.s, 800);
      ctx.textAlign = 'left';
      shadowText(ctx, 'THE PALE TIDE ▸', lx, ly, UI.tide);
    }
  }

  function paintTide(ctx, L, front) {
    const t = mode.time;
    const pts = [];
    const top = L.oy, bottom = L.oy + SECTOR_H * L.k;
    for (let y = top; y <= bottom + 12; y += 12) {
      const wy = (y - L.oy) / L.k;
      const wob = (fbm2(7, wy / 260, t * 0.15) - 0.5) * 140;
      pts.push([L.ox + (front + wob) * L.k, y]);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.ox, top, SECTOR_W * L.k, bottom - top);
    ctx.clip();
    const g = ctx.createLinearGradient(L.ox + (front - 500) * L.k, 0, L.ox + front * L.k, 0);
    g.addColorStop(0, 'rgba(200,188,250,0.46)');
    g.addColorStop(1, 'rgba(200,188,250,0.12)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(L.ox, top);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(L.ox, bottom + 12);
    ctx.closePath();
    ctx.fill();
    // Inside the front: drifting pale mist, so the Tide reads as a fog eating the stars.
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.75;
    ctx.globalCompositeOperation = 'lighter';
    const mist = tideMist();
    const tw = mist.width * 2;
    const drift = (t * 6) % tw;
    for (let mx = L.ox - drift; mx < L.ox + front * L.k + 40; mx += tw) ctx.drawImage(mist, mx, top, tw, bottom - top + 12);
    ctx.restore();
    // A wide soft glow along the front before its bright edge line.
    ctx.strokeStyle = 'rgba(225,212,255,0.16)';
    ctx.lineWidth = 26;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x - 8, y) : ctx.moveTo(x - 8, y)));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,255,0.9)';
    ctx.shadowColor = 'rgba(220,200,255,1)';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
  }

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const L = layout();
    const here = currentStar(survey);
    const st = stats(survey);
    const plotted = course();
    const tag = plotted && courseTag(ctx, L, s, plotted);
    drawBackdrop(ctx, mode.backdrop, 0, 0, w, h, mode.time);

    // Grid and frame.
    ctx.strokeStyle = 'rgba(140,160,255,0.07)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= SECTOR_W; gx += 250) {
      const [x] = L.toScreen(gx, 0);
      ctx.beginPath(); ctx.moveTo(x, L.oy); ctx.lineTo(x, L.oy + SECTOR_H * L.k); ctx.stroke();
    }
    for (let gy = 0; gy <= SECTOR_H; gy += 250) {
      const [, y] = L.toScreen(0, gy);
      ctx.beginPath(); ctx.moveTo(L.ox, y); ctx.lineTo(L.ox + SECTOR_W * L.k, y); ctx.stroke();
    }

    // Dust murk.
    for (const c of sector.murk) {
      const [x, y] = L.toScreen(c.x, c.y);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.rot);
      ctx.scale(c.rx * L.k, c.ry * L.k);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(150,110,80,0.32)');
      g.addColorStop(0.7, 'rgba(120,90,70,0.18)');
      g.addColorStop(1, 'rgba(120,90,70,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // The murk's name gives way to the course's cost tag where the two would meet.
      if (tag && x + 40 * s > tag.x && x - 40 * s < tag.x + tag.w && y + 8 * s > tag.y && y - 8 * s < tag.y + tag.h) continue;
      setFont(ctx, 10 * s, 700);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(220,180,140,0.42)';
      ctx.fillText('DUST MURK', x, y + 3);
    }

    // Resonance bearings: one wedge per unrecovered Echo Core, from the latest star that heard it
    // (older bearings to the same core would stack into a grey fan).
    const latestHint = new Map();
    for (const hint of survey.hints) latestHint.set(hint.coreIndex, hint);
    for (const hint of latestHint.values()) {
      const core = sector.cores[hint.coreIndex];
      if (core.found || core.pinpointed) continue;
      const from = sector.stars[hint.fromId];
      const [x, y] = L.toScreen(from.x, from.y);
      const len = Math.max(hint.length * L.k, 130 * s);
      const g = ctx.createRadialGradient(x, y, 0, x, y, len);
      g.addColorStop(0, 'rgba(190,160,255,0.42)');
      g.addColorStop(0.7, 'rgba(190,160,255,0.16)');
      g.addColorStop(1, 'rgba(190,160,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, len, hint.angle - hint.spread, hint.angle + hint.spread);
      ctx.closePath();
      ctx.fill();
      setFont(ctx, 10 * s, 700);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(214,196,255,0.85)';
      ctx.fillText('RESONANCE', x + Math.cos(hint.angle) * (len + 34 * s), y + Math.sin(hint.angle) * (len + 34 * s) + 3);
      ctx.strokeStyle = 'rgba(201,178,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      for (const [a, b] of [[0.12, 1]]) {
        ctx.moveTo(x + Math.cos(hint.angle) * len * a, y + Math.sin(hint.angle) * len * a);
        ctx.lineTo(x + Math.cos(hint.angle) * len * b, y + Math.sin(hint.angle) * len * b);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Route flown so far: a warm trail with a soft glow under it.
    ctx.beginPath();
    survey.route.forEach((id, i) => {
      const [x, y] = L.toScreen(sector.stars[id].x, sector.stars[id].y);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,196,107,0.16)';
    ctx.lineWidth = 8 * s;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,206,130,0.9)';
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();

    // Drive range.
    const [hx, hy] = L.toScreen(here.x, here.y);
    ctx.strokeStyle = 'rgba(111,247,216,0.5)';
    ctx.fillStyle = 'rgba(111,247,216,0.05)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, st.jumpRange * L.k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const target = mode.selected ?? mode.hover;
    if (target && target !== here) {
      const [tx, ty] = L.toScreen(target.x, target.y);
      const ok = !jumpBlocker(survey, target);
      ctx.strokeStyle = ok ? UI.teal : UI.danger;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      // Where the Tide will stand when the jump ends.
      const p = jumpPreview(survey, target);
      const fx = L.ox + tideFrontX(survey.day + p.days) * L.k;
      if (fx > L.ox) {
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = 'rgba(233,226,255,0.6)';
        ctx.beginPath();
        ctx.moveTo(fx, L.oy);
        ctx.lineTo(fx, L.oy + SECTOR_H * L.k);
        ctx.stroke();
        ctx.setLineDash([]);
        setFont(ctx, 11 * s, 700);
        ctx.textAlign = 'left';
        shadowText(ctx, `Tide on arrival (day ${Math.floor(survey.day + p.days)})`, fx + 6, L.oy + SECTOR_H * L.k - 8, UI.tide);
      }
    }

    drawTide(ctx, L);
    if (plotted) drawCourse(ctx, L, s, plotted, tag);

    // Stars.
    for (const star of sector.stars) {
      const [x, y] = L.toScreen(star.x, star.y);
      if (star.special === 'gate') {
        const awake = survey.coresHeld.length >= 4;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 46 * s);
        glow.addColorStop(0, awake ? 'rgba(127,255,224,0.42)' : 'rgba(190,160,255,0.42)');
        glow.addColorStop(1, 'rgba(190,160,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 46 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = awake ? '#7fffe0' : UI.violet;
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(x, y, (9 + i * 6) * s, mode.time * (i % 2 ? -0.6 : 0.6), mode.time * (i % 2 ? -0.6 : 0.6) + 4.5);
          ctx.stroke();
        }
        setFont(ctx, 13 * s, 800);
        ctx.textAlign = 'center';
        shadowText(ctx, 'THE CHOIR GATE', x, y - 32 * s, awake ? '#7fffe0' : UI.violet);
        continue;
      }
      if (star.known < 1) {
        // Uncharted: a faint signal with a dashed ring, so the unknown east reads as places still to reach.
        if (!star.lost) {
          const halo = ctx.createRadialGradient(x, y, 0, x, y, 9 * s);
          halo.addColorStop(0, 'rgba(190,206,255,0.34)');
          halo.addColorStop(1, 'rgba(190,206,255,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(x, y, 9 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = star.lost ? 'rgba(230,225,255,0.2)' : 'rgba(214,226,255,0.85)';
        ctx.beginPath();
        ctx.arc(x, y, 2.6 * s, 0, Math.PI * 2);
        ctx.fill();
        if (!star.lost) {
          ctx.strokeStyle = 'rgba(170,190,255,0.35)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2 * s, 3 * s]);
          ctx.beginPath();
          ctx.arc(x, y, 7 * s, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        continue;
      }
      const cls = STAR_CLASSES[star.cls];
      const r = (star.cls === 'blue' ? 7.5 : star.cls === 'red' ? 5.5 : 6.5) * s;
      if (star.lost) {
        ctx.fillStyle = 'rgba(230,225,255,0.4)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5.5);
      g.addColorStop(0, rgba(cls.color, 0.95));
      g.addColorStop(0.3, rgba(cls.color, 0.36));
      g.addColorStop(1, rgba(cls.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 5.5, 0, Math.PI * 2);
      ctx.fill();
      // Four-point glint, then the white-hot disc.
      ctx.fillStyle = rgba(cls.color, 0.5);
      ctx.fillRect(x - r * 2.6, y - 0.6 * s, r * 5.2, 1.2 * s);
      ctx.fillRect(x - 0.6 * s, y - r * 2.6, 1.2 * s, r * 5.2);
      ctx.fillStyle = rgba(mixColor(cls.color, [255, 255, 255], 0.45), 1);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (star.visited) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x, y, r + 4 * s, 0, Math.PI * 2);
        ctx.stroke();
        // Its worlds as beads on the ring: teal once surveyed, grey while not.
        const n = star.planets.length;
        star.planets.forEach((p, i) => {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.55;
          ctx.fillStyle = p.scanned ? '#6ff7d8' : 'rgba(200,200,220,0.6)';
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * (r + 4 * s), y + Math.sin(a) * (r + 4 * s), 1.9 * s, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      if (star.outpost) {
        ctx.fillStyle = UI.amber;
        ctx.fillRect(x + 7 * s, y - 12 * s, 6 * s, 8 * s);
        ctx.fillStyle = '#fff3cf';
        ctx.fillRect(x + 8.5 * s, y - 10 * s, 3 * s, 3 * s);
      }
      const coreMarked = star.coreIndex !== undefined && sector.cores[star.coreIndex].pinpointed && !sector.cores[star.coreIndex].found;
      if (coreMarked) {
        const pr = (12 + Math.sin(mode.time * 4) * 2) * s;
        ctx.strokeStyle = '#7fffe0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y - pr); ctx.lineTo(x + pr, y); ctx.lineTo(x, y + pr); ctx.lineTo(x - pr, y); ctx.closePath();
        ctx.stroke();
        setFont(ctx, 11 * s, 800);
        ctx.textAlign = 'center';
        shadowText(ctx, 'ECHO CORE', x, y - 18 * s, '#7fffe0');
        setFont(ctx, 11 * s, 600);
        shadowText(ctx, star.name, x, y + 26 * s, UI.text);
      }
      // A marked core star already carries its name under the diamond.
      if (!coreMarked && (star.visited || star === mode.hover || star === mode.selected || star.outpost)) {
        setFont(ctx, 11 * s, 600);
        ctx.textAlign = 'center';
        shadowText(ctx, star.name, x, y + 18 * s, star.visited ? UI.text : UI.textDim);
      }
    }

    // The Moth's position: a pulsing ring on its star and the skiff's arrow above it, dark-edged so
    // it reads over an orange star.
    const pulse = (13 + Math.sin(mode.time * 3) * 2) * s;
    ctx.strokeStyle = UI.amber;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy - 26 * s);
    ctx.rotate(Math.PI);
    ctx.fillStyle = UI.amber;
    ctx.strokeStyle = 'rgba(10,8,24,0.9)';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = UI.amber;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -9 * s); ctx.lineTo(7 * s, 6 * s); ctx.lineTo(0, 2 * s); ctx.lineTo(-7 * s, 6 * s); ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    setFont(ctx, 11 * s, 800);
    ctx.textAlign = 'center';
    shadowText(ctx, 'MOTH', hx, hy - 38 * s, UI.amber);

    if (mode.warp) drawWarp(ctx, w, h);
    drawStatusPanel(ctx, survey, s, mode.time);
    drawRoutePanel(ctx, s, h);
    setFont(ctx, 22 * s, 800);
    ctx.textAlign = 'left';
    shadowText(ctx, `STAR CHART · ${sector.name.toUpperCase()}`, 334 * s, 40 * s, UI.amber, 10);
    setFont(ctx, 13 * s, 600);
    shadowText(ctx, 'Click a star to plot · F: follow course · J: jump · M: return', 334 * s, 60 * s, UI.textDim);
    drawObjective(ctx, nextObjective(survey), w - 444 * s, 22 * s, 430 * s, s, mode.time);
    drawLegend(ctx, w, h, s);
    drawToast(ctx, mode.toast, w, h, s);
  };

  /**
   * The plotted course to the next goal: a marching dashed line through each hop, numbered on its
   * legs, and a tag with what the whole chain costs, so a long trip reads as a plan of jumps.
   */
  /**
   * The cost tag of the plotted course: under the goal's label, pointing back along the course.
   * Returns its box, colour and two text lines.
   */
  function courseTag(ctx, L, s, plotted) {
    const short = plotted.fuel > survey.fuel && !plotted.refuel;
    const goal = plotted.hops[plotted.hops.length - 1];
    const [gx, gy] = L.toScreen(goal.x, goal.y);
    const n = plotted.hops.length;
    const head = `PLOTTED COURSE · ${n} jump${n > 1 ? 's' : ''}`;
    const tail = short ? ` · tank holds ${Math.floor(survey.fuel)}: refuel en route` : plotted.refuel ? ' · Lamp Station en route' : '';
    const body = `${plotted.fuel} fuel · ${plotted.days} days${tail}`;
    setFont(ctx, 11 * s, 800);
    const headW = ctx.measureText(head).width;
    setFont(ctx, 11 * s, 600);
    const w = Math.max(headW, ctx.measureText(body).width) + 20 * s;
    return { x: Math.min(gx - w / 2, game.w - 16 * s - w), y: gy + 36 * s, w, h: 38 * s, head, body, color: short ? [255, 170, 110] : [111, 247, 216] };
  }

  function drawCourse(ctx, L, s, plotted, tag) {
    const here = currentStar(survey);
    const pts = [here, ...plotted.hops].map((star) => L.toScreen(star.x, star.y));
    const color = tag.color;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(color, 0.18);
    ctx.lineWidth = 9 * s;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = rgba(color, 0.9);
    ctx.lineWidth = 2.2 * s;
    ctx.setLineDash([7 * s, 6 * s]);
    ctx.lineDashOffset = -mode.time * 18 * s;
    ctx.stroke();
    ctx.setLineDash([]);
    // Leg numbers at the middle of each jump.
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2;
      ctx.fillStyle = 'rgba(8,10,28,0.92)';
      ctx.strokeStyle = rgba(color, 0.95);
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.arc(mx, my, 8 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      setFont(ctx, 10 * s, 800);
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(color, 1);
      ctx.fillText(String(i), mx, my + 3.5 * s);
    }
    ctx.fillStyle = 'rgba(8,10,28,0.9)';
    ctx.strokeStyle = rgba(color, 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(tag.x, tag.y, tag.w, tag.h, 5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    setFont(ctx, 11 * s, 800);
    ctx.fillStyle = rgba(color, 1);
    ctx.fillText(tag.head, tag.x + 10 * s, tag.y + 15 * s);
    setFont(ctx, 11 * s, 600);
    ctx.fillStyle = UI.text;
    ctx.fillText(tag.body, tag.x + 10 * s, tag.y + 30 * s);
    ctx.restore();
  }

  function drawRoutePanel(ctx, s, h) {
    const x = 14 * s, y = 206 * s, w = 292 * s, ph = h - y - 14 * s;
    panel(ctx, x, y, w, ph, { title: 'ROUTE PLANNER', titleSize: 13 * s });
    const target = mode.selected ?? mode.hover;
    let ty = y + 50 * s;
    const line = (label, value, color = UI.text) => {
      setFont(ctx, 13 * s, 600);
      ctx.textAlign = 'left';
      ctx.fillStyle = UI.textDim;
      ctx.fillText(label, x + 14 * s, ty);
      setFont(ctx, 14 * s, 700, true);
      ctx.textAlign = 'right';
      ctx.fillStyle = color;
      ctx.fillText(value, x + w - 14 * s, ty);
      ty += 22 * s;
    };
    if (!target) {
      setFont(ctx, 14 * s, 600);
      ctx.textAlign = 'left';
      ctx.fillStyle = UI.text;
      ['Pick a star to see the fuel and days', 'a jump costs, and how close the', 'Tide will be when you arrive.', '', 'Violet wedges: Choir resonance.', 'Diamonds: Echo Cores located.', 'Gold lamps: Lamp Stations.'].forEach((l, i) => ctx.fillText(l, x + 14 * s, ty + i * 20 * s));
      drawRouteLog(ctx, x, w, h, s);
      return;
    }
    const cls = STAR_CLASSES[target.cls];
    setFont(ctx, 18 * s, 800);
    ctx.textAlign = 'left';
    ctx.fillStyle = target.special === 'gate' ? UI.violet : rgba(cls.color, 1);
    ctx.fillText(target.name, x + 14 * s, ty);
    ty += 22 * s;
    setFont(ctx, 13 * s, 600);
    ctx.fillStyle = UI.textDim;
    ctx.fillText(`${cls.label}${target.visited ? ' · charted' : ' · uncharted'}`, x + 14 * s, ty);
    ty += 28 * s;
    if (target.visited || target.known >= 1) {
      line('Worlds', target.visited ? `${target.planets.length} (${target.planets.filter((p) => p.scanned).length} surveyed)` : `${target.planets.length} sensed`);
      line('Lamp Station', target.outpost ? 'yes: fuel, repair' : 'none', target.outpost ? UI.amber : UI.textDim);
    }
    if (!target.special && target !== currentStar(survey)) {
      // Scans pay more the deeper the star lies: the reason to push east past the safe stars.
      const pay = depthPay(target), herePay = depthPay(currentStar(survey));
      line('Scan pay', `×${pay.toFixed(2)} (here ×${herePay.toFixed(2)})`, pay > herePay ? UI.amber : UI.textDim);
    }
    if (target.coreIndex !== undefined && sector.cores[target.coreIndex].pinpointed) line('Echo Core', sector.cores[target.coreIndex].found ? 'recovered' : 'HERE', '#7fffe0');
    if (inMurk(sector, target.x, target.y)) line('Dust murk', '+35% fuel', '#e0b48c');
    const leg = course()?.hops.indexOf(target) ?? -1;
    if (leg >= 0) line('Plotted course', `jump ${leg + 1} of ${course().hops.length}`, UI.teal);
    const here = currentStar(survey);
    if (target !== here) {
      const p = jumpPreview(survey, target);
      const st = stats(survey);
      line('Distance', `${p.distance} / ${st.jumpRange} ly`, p.distance > st.jumpRange ? UI.danger : UI.text);
      line('Fuel cost', `${p.fuel} of ${Math.floor(survey.fuel)}`, p.fuel > survey.fuel ? UI.danger : UI.amber);
      line('Days', `${p.days}  (arrive day ${Math.floor(survey.day + p.days)})`);
      const gapAfter = Math.round(target.x - tideFrontX(survey.day + p.days));
      line('Tide gap on arrival', `${gapAfter} ly`, gapAfter < 150 ? UI.danger : UI.tide);
      const blocker = jumpBlocker(survey, target) ?? (inWell() ? 'Clear the jump limit first' : null);
      ty += 8 * s;
      if (button(ctx, game.input, x + 14 * s, ty, w - 28 * s, 38 * s, blocker ? blocker.toUpperCase() : `ENGAGE DRIVE  →  ${target.name.toUpperCase()}`, { enabled: !blocker, color: blocker ? UI.danger : UI.teal, size: 14 * s })) engage(target);
      ty += 50 * s;
    } else {
      line('You are here', `day ${Math.floor(survey.day)}`, UI.amber);
    }
    drawRouteLog(ctx, x, w, h, s);
  }

  /** The discovery log at the foot of the route planner; tall enough for wrapped entries in the narrow column. */
  function drawRouteLog(ctx, x, w, h, s) {
    const rows = 7;
    drawDiscoveryLog(ctx, survey, x, h - 14 * s - (40 + 24 * rows) * s, w, rows, s);
  }

  function drawLegend(ctx, w, h, s) {
    const items = [['◆', '#7fffe0', 'Echo Core'], ['▮', UI.amber, 'Lamp Station'], ['◯', UI.text, 'Charted'], ['∷', 'rgba(200,214,255,0.8)', 'Uncharted'], ['◔', UI.violet, 'Resonance'], ['▌', UI.tide, 'Pale Tide']];
    let x = w - 16 * s;
    setFont(ctx, 12 * s, 600);
    ctx.textAlign = 'right';
    for (let i = items.length - 1; i >= 0; i--) {
      const [g, c, label] = items[i];
      shadowText(ctx, label, x, h - 22 * s, UI.textDim);
      x -= ctx.measureText(label).width + 6 * s;
      shadowText(ctx, g, x, h - 22 * s, c);
      x -= ctx.measureText(g).width + 18 * s;
    }
  }

  function drawWarp(ctx, w, h) {
    const k = Math.min(1, mode.warp.t / 1.1);
    ctx.save();
    ctx.fillStyle = `rgba(6,4,20,${k * 0.85})`;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 160; i++) {
      const a = i * 2.399;
      const r0 = ((i * 37) % 100) / 100 * w * 0.1 + k * k * w * 0.6;
      const len = 20 + k * k * 300;
      ctx.strokeStyle = i % 3 ? `rgba(200,190,255,${k})` : `rgba(255,210,150,${k})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * (r0 + len), Math.sin(a) * (r0 + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  return mode;
}
