// System flight: Newtonian thrust and drift around a star, orbiting worlds, a predicted
// trajectory, the scan beam, gas-giant skimming, flares, belts, docking and landing.

import { createRng, hashSeed, clamp, dist } from '../core/random.js';
import { STAR_CLASSES, senseAround } from '../world/sector.js';
import { drawBeltRock } from '../render/belt-art.js';
import { makeComet, cometPosition, advanceComet, cometTailLength, cometYield } from '../world/comets.js';
import { drawComet, drawCometOrbit } from '../render/comet-art.js';
import { PLANET_KINDS, FEATURES } from '../world/planets.js';
import { stats, currentStar, completeScan, addLog, passDays, checkEndings, declareVictory, nextObjective } from '../world/survey.js';
import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawPlanet, drawStar, drawGate } from '../render/planet-painter.js';
import { drawMoth, drawStation, drawDerelict } from '../render/craft-art.js';
import { createParticles, emitSpark, emitBurst, emitRing, emitText, updateParticles, drawParticles } from '../render/particles.js';
import { drawStatusPanel, drawDiscoveryLog, drawPrompts, drawLocationTitle, drawObjective, drawToast, updateToast, makeToast, ageLog } from '../render/hud.js';
import { UI, rgba, setFont, shadowText, panel } from '../render/draw-kit.js';

const THRUST = 130;
const TURN = 3.4;
const FUEL_BURN = 0.75;
/** Thrust left on the reserve cells once the tank is dry, as a share of full thrust. */
const RESERVE_THRUST = 0.3;
const DAY_SECONDS = 40;
/** How long the Moth's wake lingers behind it. */
const WAKE_SECONDS = 3.5;

export function planetPosition(p) {
  return [Math.cos(p.angle) * p.orbit, Math.sin(p.angle) * p.orbit];
}

function starMassGM(star) {
  return 1.8e6 * (STAR_CLASSES[star.cls]?.mass ?? 1);
}

function planetGM(p) {
  return p.radius * p.radius * (p.kind === 'gas' ? 26 : 38);
}

function makeBelt(star) {
  if (!star.belt) return [];
  const rng = createRng(hashSeed(star.seed, 55));
  const rocks = [];
  for (let i = 0; i < star.belt.count; i++) {
    const orbit = star.belt.radius + rng.range(-star.belt.width, star.belt.width);
    rocks.push({ orbit, angle: rng.range(0, Math.PI * 2), size: rng.range(5, 14), speed: 7 / Math.pow(orbit, 1.1), spin: rng.range(0, 6), sides: rng.int(5, 8), seedShape: i * 7.31 + (star.seed % 97) });
  }
  return rocks;
}

/** Creates the flight scene for the current star. `arrival` = 'jump' | 'launch' | 'undock' | 'shot'. */
export function createFlightMode(game, opts = {}) {
  const survey = game.survey;
  const star = currentStar(survey);
  const cls = STAR_CLASSES[star.cls];
  const isGate = star.special === 'gate';
  const st0 = stats(survey);
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: 0, thrust: 0 };
  if (!('comet' in star)) star.comet = makeComet(star);
  if (opts.from) {
    const [px, py] = opts.from.kind === 'planet' ? planetPosition(opts.from.body) : [Math.cos(opts.from.body.angle) * opts.from.body.orbit, Math.sin(opts.from.body.angle) * opts.from.body.orbit];
    const out = Math.atan2(py, px);
    const off = (opts.from.body.radius ?? 30) + 50;
    ship.x = px + Math.cos(out) * off;
    ship.y = py + Math.sin(out) * off;
    ship.angle = out;
    const v = Math.sqrt(starMassGM(star) / Math.hypot(ship.x, ship.y));
    ship.vx = -Math.sin(out) * v * 0.9;
    ship.vy = Math.cos(out) * v * 0.9;
  } else {
    const a = createRng(hashSeed(star.seed, survey.stats.jumps)).range(0, Math.PI * 2);
    const r = Math.min(star.systemRadius * 0.82, (star.wellRadius ?? 900) + 260);
    ship.x = Math.cos(a) * r;
    ship.y = Math.sin(a) * r;
    ship.angle = a + Math.PI;
    const v = Math.sqrt(starMassGM(star) / r) * 0.55;
    ship.vx = -Math.sin(a) * v;
    ship.vy = Math.cos(a) * v;
  }

  const mode = {
    name: 'flight',
    star,
    ship,
    camera: { x: ship.x, y: ship.y, zoom: opts.zoom ?? 0.72 },
    backdrop: createBackdrop(star.seed),
    particles: createParticles(),
    belt: makeBelt(star),
    scan: { target: null, progress: 0, active: false },
    lock: null,
    toast: opts.arrival === 'jump' ? makeToast(`ARRIVED: ${star.name.toUpperCase()}`, `${cls.label} · ${star.planets.length} worlds${star.outpost ? ' · Lamp Station' : ''}${star.belt ? ' · debris belt' : ''}`, UI.amber, 4) : null,
    flare: { timer: 14, warn: false, wave: -1 },
    damageCooldown: 0,
    skimming: null,
    near: null,
    time: 0,
    trajectory: { pts: [], hit: null },
    wake: [],
    message: null,
  };
  if (opts.arrival === 'jump') emitBurst(mode.particles, ship.x, ship.y, [200, 180, 255], 30, 200);

  const bodies = () => {
    const list = star.planets.map((p) => {
      const [x, y] = planetPosition(p);
      return { kind: 'planet', body: p, x, y, r: p.radius };
    });
    if (star.station) list.push({ kind: 'station', body: star.station, x: Math.cos(star.station.angle) * star.station.orbit, y: Math.sin(star.station.angle) * star.station.orbit, r: 30 });
    if (star.derelict) list.push({ kind: 'derelict', body: star.derelict, x: Math.cos(star.derelict.angle) * star.derelict.orbit, y: Math.sin(star.derelict.angle) * star.derelict.orbit, r: 22 });
    if (star.comet) {
      const [x, y] = cometPosition(star.comet);
      list.push({ kind: 'comet', body: star.comet, x, y, r: 20 });
    }
    return list;
  };

  function gravityAt(x, y, list) {
    let ax = 0, ay = 0;
    const r2 = x * x + y * y;
    const r = Math.sqrt(r2) || 1;
    const g = starMassGM(star) / Math.max(r2, 900);
    ax -= (x / r) * g;
    ay -= (y / r) * g;
    for (const b of list) {
      if (b.kind !== 'planet') continue;
      const dx = b.x - x, dy = b.y - y;
      const d2 = dx * dx + dy * dy;
      const d = Math.sqrt(d2) || 1;
      const gp = planetGM(b.body) / Math.max(d2, b.r * b.r);
      ax += (dx / d) * gp;
      ay += (dy / d) * gp;
    }
    return [ax, ay];
  }

  /**
   * Coasting path under gravity for the next ~9 s, as [x, y, seconds] points, and what ends it
   * early: the corona or a world in the way (`hit`), so the pilot sees a burn that is needed.
   */
  function predictTrajectory(list) {
    const pts = [];
    let x = ship.x, y = ship.y, vx = ship.vx, vy = ship.vy;
    const step = 0.08;
    let hit = null;
    for (let i = 0; i < 110 && !hit; i++) {
      const [ax, ay] = gravityAt(x, y, list);
      vx += ax * step; vy += ay * step;
      x += vx * step; y += vy * step;
      const secs = (i + 1) * step;
      if (i % 2 === 0) pts.push([x, y, secs]);
      if (!isGate && Math.hypot(x, y) < cls.radius * 2.4) hit = { label: 'CORONA', secs };
      const body = list.find((b) => b.kind === 'planet' && dist(x, y, b.x, b.y) < b.r);
      if (body) hit = { label: `CONTACT ${body.body.name}`, secs };
      if (hit) pts.push([x, y, secs]);
    }
    return { pts, hit };
  }

  function scannable(b) {
    if (b.kind === 'planet') return !b.body.scanned;
    if (b.kind === 'derelict' || b.kind === 'comet') return !b.body.scanned;
    return false;
  }

  function pickScanTarget(list, range) {
    if (mode.lock && scannable(mode.lock) && dist(ship.x, ship.y, mode.lock.x, mode.lock.y) - mode.lock.r <= range) return mode.lock;
    let best = null, bestD = Infinity;
    for (const b of list) {
      if (!scannable(b)) continue;
      const d = dist(ship.x, ship.y, b.x, b.y) - b.r;
      if (d < range && d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  function finishScan(target) {
    const p = mode.particles;
    if (target.kind === 'planet') {
      const res = completeScan(survey, target.body);
      const planet = target.body;
      const def = PLANET_KINDS[planet.kind];
      const isCore = planet.features.includes('core');
      emitBurst(p, target.x, target.y, isCore ? [127, 255, 224] : [111, 247, 216], 44, 180);
      emitText(p, target.x, target.y - target.r - 30, `+${res?.value ?? 0} ⟡`, UI.amber);
      mode.toast = makeToast(
        isCore ? 'ECHO CORE SIGNAL — LAND TO RECOVER IT' : `WORLD SURVEYED: ${planet.name.toUpperCase()}`,
        `${def.label} · ${planet.features.map((f) => FEATURES[f].label).join(' · ')}`,
        isCore ? '#7fffe0' : UI.teal, 5, planet, `+${res?.value ?? 0} ⟡`);
      game.audio.discovery(isCore);
    } else if (target.kind === 'derelict') {
      const d = target.body;
      d.scanned = true;
      const rng = createRng(hashSeed(star.seed, 999));
      const cx = Math.min(2900, star.x + rng.range(300, 650)), cy = clamp(star.y + rng.range(-350, 350), 100, 1700);
      const charted = senseAround(survey.sector, cx, cy, 380);
      survey.credits += 35;
      addLog(survey, 'wreck', `${d.name}: nav log recovered, ${charted} stars charted to the east`, 35);
      emitBurst(p, target.x, target.y, [255, 179, 224], 30, 140);
      emitText(p, target.x, target.y - 40, '+35 ⟡', UI.amber);
      mode.toast = makeToast(`DERELICT DATA: ${d.name.toUpperCase()}`, `Nav log decoded: ${charted} distant stars added to the chart`, '#ffb3e0', 4.5, null, '+35 ⟡');
      game.audio.discovery(false);
    } else if (target.kind === 'comet') {
      const c = target.body;
      c.scanned = true;
      const got = cometYield(c, Math.hypot(target.x, target.y), Math.max(0, stats(survey).fuelMax - survey.fuel));
      survey.fuel += got.fuel;
      survey.credits += got.marks;
      survey.stats.samples++;
      const ice = got.fuel > 0 ? `+${got.fuel} fuel ice` : 'tanks already full';
      addLog(survey, 'fuel', `${c.name}: coma sampled, ${ice}`, got.marks);
      emitBurst(p, target.x, target.y, [170, 225, 255], 36, 160);
      emitText(p, target.x, target.y - 40, got.fuel > 0 ? `+${got.fuel} fuel` : `+${got.marks} ⟡`, '#8fd8ff');
      mode.toast = makeToast(`COMET SAMPLED: ${c.name.toUpperCase()}`, `Coma ice: ${ice}, +${got.marks} marks`, '#8fd8ff', 4.5, null, got.fuel > 0 ? `+${got.fuel} fuel` : `+${got.marks} ⟡`);
      game.audio.discovery(false);
    }
  }

  function hurt(amount, why) {
    survey.hull = Math.max(0, survey.hull - amount);
    game.shake = Math.min(12, (game.shake ?? 0) + amount * 0.8);
    if (why && mode.damageCooldown <= 0) {
      addLog(survey, 'danger', why);
      mode.damageCooldown = 2.5;
      game.audio.alarm();
    }
  }

  mode.update = (dt) => {
    const input = game.input;
    const st = stats(survey);
    mode.time += dt;
    mode.damageCooldown -= dt;
    if (!opts.frozen) {
      for (const p of star.planets) p.angle += p.angularSpeed * dt;
      if (star.station) star.station.angle += (6 / Math.pow(star.station.orbit, 1.1)) * dt;
      if (star.derelict) star.derelict.angle += (3 / Math.pow(star.derelict.orbit, 1.1)) * dt;
      if (star.comet) advanceComet(star.comet, dt);
      for (const r of mode.belt) { r.angle += r.speed * dt; r.spin += dt * 0.6; }
      passDays(survey, dt / DAY_SECONDS);
    }
    const list = bodies();

    // Steering: keys rotate; holding the left mouse button turns toward the cursor and thrusts.
    const mouse = input.mouse;
    let thrusting = false, retro = false;
    if (input.down('a', 'ArrowLeft')) ship.angle -= TURN * dt;
    if (input.down('d', 'ArrowRight')) ship.angle += TURN * dt;
    if (mouse.left && !opts.frozen) {
      const [wx, wy] = mode.toWorld(mouse.x, mouse.y);
      const want = Math.atan2(wy - ship.y, wx - ship.x);
      let diff = ((want - ship.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ship.angle += clamp(diff, -TURN * dt * 1.4, TURN * dt * 1.4);
      if (Math.abs(diff) < 0.5) thrusting = true;
    }
    if (input.down('w', 'ArrowUp')) thrusting = true;
    if (input.down('s', 'ArrowDown')) retro = true;
    // With the tank dry the reserve cells still give a weak push, so a pilot can always crawl to a
    // gas giant, an ice world or a station in this system; only jumps need real fuel.
    const dry = survey.fuel <= 0;
    const boost = dry ? RESERVE_THRUST : input.down('Shift') ? 2 : 1;

    const [gx, gy] = gravityAt(ship.x, ship.y, list);
    ship.vx += gx * dt;
    ship.vy += gy * dt;
    if (thrusting) {
      ship.vx += Math.cos(ship.angle) * THRUST * boost * dt;
      ship.vy += Math.sin(ship.angle) * THRUST * boost * dt;
      survey.fuel = Math.max(0, survey.fuel - FUEL_BURN * boost * dt);
      for (let i = 0; i < 2 * boost; i++) {
        const a = ship.angle + Math.PI + (Math.random() - 0.5) * 0.5;
        const v = 120 + Math.random() * 100;
        emitSpark(mode.particles, ship.x - Math.cos(ship.angle) * 14, ship.y - Math.sin(ship.angle) * 14, ship.vx + Math.cos(a) * v, ship.vy + Math.sin(a) * v, 0.5 + Math.random() * 0.4, Math.random() < 0.5 ? [255, 180, 90] : [190, 120, 255], 2.4);
      }
    }
    if (retro) {
      const sp = Math.hypot(ship.vx, ship.vy);
      if (sp > 1) {
        const dec = Math.min(sp, THRUST * 0.8 * (dry ? RESERVE_THRUST : 1) * dt);
        ship.vx -= (ship.vx / sp) * dec;
        ship.vy -= (ship.vy / sp) * dec;
        survey.fuel = Math.max(0, survey.fuel - FUEL_BURN * 0.8 * dt);
        if (Math.random() < 0.6) emitSpark(mode.particles, ship.x + Math.cos(ship.angle) * 12, ship.y + Math.sin(ship.angle) * 12, ship.vx + Math.cos(ship.angle) * 80, ship.vy + Math.sin(ship.angle) * 80, 0.3, [160, 220, 255], 2);
      }
    }
    ship.thrust += ((thrusting ? boost : 0) - ship.thrust) * Math.min(1, dt * 10);
    game.audio.thrust(thrusting ? 0.5 * boost : retro ? 0.25 : 0);
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    recordWake();

    // The edge of the system is soft: drift too far and the Moth is pulled back in.
    const rr = Math.hypot(ship.x, ship.y);
    if (rr > star.systemRadius + 400) {
      ship.vx -= (ship.x / rr) * 60 * dt;
      ship.vy -= (ship.y / rr) * 60 * dt;
    }

    // Star heat and collisions with worlds.
    // The corona burns harder toward the star, at most 14 hull a second: deadly to linger in, survivable to cross.
    if (!isGate && rr < cls.radius * 2.4) hurt(Math.min(14, (cls.radius * 2.4 - rr) * 0.15) * dt, `Hull scorched by ${star.name}'s corona`);
    if (rr < cls.radius) {
      const k = cls.radius / rr;
      ship.x *= k; ship.y *= k;
      ship.vx = (ship.x / cls.radius) * 80; ship.vy = (ship.y / cls.radius) * 80;
    }
    mode.skimming = null;
    for (const b of list) {
      if (b.kind !== 'planet') continue;
      const d = dist(ship.x, ship.y, b.x, b.y);
      if (b.body.kind === 'gas' && d < b.r * 1.38 && d > b.r) {
        mode.skimming = b;
        const gain = b.body.skimReserve > 0 ? Math.min(b.body.skimReserve, st.scoopRate * dt) : 0;
        if (gain > 0 && survey.fuel < st.fuelMax) {
          survey.fuel = Math.min(st.fuelMax, survey.fuel + gain);
          b.body.skimReserve -= gain;
          if (Math.random() < 0.5) emitSpark(mode.particles, ship.x, ship.y, -ship.vx * 0.3 + (Math.random() - 0.5) * 60, -ship.vy * 0.3 + (Math.random() - 0.5) * 60, 0.7, [255, 220, 160], 2);
        }
        ship.vx *= 1 - 0.25 * dt;
        ship.vy *= 1 - 0.25 * dt;
        hurt(1.2 * dt, null);
      }
      if (d < b.r) {
        const nx = (ship.x - b.x) / d, ny = (ship.y - b.y) / d;
        ship.x = b.x + nx * (b.r + 1);
        ship.y = b.y + ny * (b.r + 1);
        const vn = ship.vx * nx + ship.vy * ny;
        const impact = Math.abs(vn);
        ship.vx -= 1.6 * vn * nx;
        ship.vy -= 1.6 * vn * ny;
        if (impact > 40) hurt(impact * 0.12, `Hard contact with ${b.body.name}`);
      }
    }
    for (const r of mode.belt) {
      const rx = Math.cos(r.angle) * r.orbit, ry = Math.sin(r.angle) * r.orbit;
      if (Math.abs(rx - ship.x) < 30 && Math.abs(ry - ship.y) < 30 && dist(rx, ry, ship.x, ship.y) < r.size + 9) {
        const nx = (ship.x - rx), ny = (ship.y - ry), d = Math.hypot(nx, ny) || 1;
        // A careful crawl through the belt only scrapes the paint; a fast pass dents the hull.
        const impact = Math.hypot(ship.vx, ship.vy);
        ship.vx = (nx / d) * 60; ship.vy = (ny / d) * 60;
        hurt(Math.max(2, Math.min(9, impact * 0.06)), 'Struck debris in the belt');
        emitBurst(mode.particles, rx, ry, [200, 190, 170], 12, 80);
      }
    }

    // Flares from blue giants and pulsars: a warning, then a wave that burns unless the hull resists.
    if (!isGate && (star.cls === 'blue' || star.cls === 'violet') && !opts.frozen) {
      const f = mode.flare;
      f.timer -= dt;
      if (f.timer < 3 && !f.warn) {
        f.warn = true;
        mode.toast = makeToast('FLARE INCOMING', 'Get behind a world or out past the well', UI.danger, 3);
        game.audio.alarm();
      }
      if (f.timer <= 0) {
        f.wave = 0;
        f.timer = 22;
        f.warn = false;
        emitRing(mode.particles, 0, 0, 1800, 2.2, [200, 220, 255], 5);
      }
      if (f.wave >= 0) {
        const prev = f.wave;
        f.wave += 820 * dt;
        if (rr >= prev && rr < f.wave) {
          const shielded = list.some((b) => b.kind === 'planet' && Math.abs(Math.atan2(b.y, b.x) - Math.atan2(ship.y, ship.x)) < (b.r / Math.hypot(b.x, b.y)) && Math.hypot(b.x, b.y) < rr);
          if (!shielded) hurt(14 * st.flareResist, 'Flare wave hit the hull');
          else mode.toast = makeToast('SHELTERED', 'The flare broke on a world', UI.teal, 2);
        }
        if (f.wave > 2200) f.wave = -1;
      }
    }

    // Scanning: hold E or the right mouse button.
    mode.near = null;
    const target = pickScanTarget(list, st.scanRange);
    mode.scan.target = target;
    mode.scan.active = (input.down('e') || mouse.right) && !!target && !opts.frozen;
    if (mode.scan.active) {
      mode.scan.progress += dt / st.scanTime;
      game.audio.scanTone(mode.scan.progress);
      if (Math.random() < 0.5) emitSpark(mode.particles, target.x + (Math.random() - 0.5) * target.r * 2, target.y + (Math.random() - 0.5) * target.r * 2, 0, 0, 0.5, [111, 247, 216], 2);
      if (mode.scan.progress >= 1) {
        finishScan(target);
        mode.scan.progress = 0;
      }
    } else {
      mode.scan.progress = Math.max(0, mode.scan.progress - dt * 0.8);
      game.audio.scanTone(0);
    }
    if (mouse.clicked && !opts.frozen) {
      const [wx, wy] = mode.toWorld(mouse.x, mouse.y);
      const hit = list.find((b) => dist(wx, wy, b.x, b.y) < b.r + 30 / mode.camera.zoom);
      if (hit) mode.lock = hit;
    }
    if (mode.lock) mode.lock = list.find((b) => b.body === mode.lock.body) ?? null;

    // Landing, docking and the Gate.
    for (const b of list) {
      const d = dist(ship.x, ship.y, b.x, b.y);
      const rel = Math.hypot(ship.vx, ship.vy);
      if (b.kind === 'planet' && b.body.landable && d < b.r + 70) mode.near = { b, ok: rel < 90, verb: 'Land on' };
      if (b.kind === 'station' && d < 90) mode.near = { b, ok: rel < 90, verb: 'Dock at' };
    }
    if (input.hit('l') && mode.near) {
      if (mode.near.ok) {
        game.audio.thrust(0);
        if (mode.near.b.kind === 'planet') {
          survey.stats.landings++;
          game.setMode('surface', { planet: mode.near.b.body });
        } else game.setMode('outpost', { station: mode.near.b.body });
        return;
      }
      mode.toast = makeToast('TOO FAST', 'Match speed first: hold S to brake', UI.danger, 2);
    }
    if (isGate && rr < 70) {
      if (survey.coresHeld.length >= 4) {
        declareVictory(survey);
        game.audio.victory();
        game.setMode('ending');
        return;
      }
      if (!mode.message) {
        mode.toast = makeToast('THE GATE IS SILENT', `It answers only to four Echo Cores (${survey.coresHeld.length}/4 aboard)`, UI.violet, 4);
        mode.message = true;
      }
    } else mode.message = null;

    if (input.hit('m', 'Tab', 'j')) {
      game.audio.thrust(0);
      game.setMode('chart', { returnTo: mode });
      return;
    }
    if (input.hit('c')) {
      game.setMode('codex', { returnTo: mode });
      return;
    }

    // Camera: follow with a lead along the velocity; the wheel zooms.
    const cam = mode.camera;
    if (mouse.wheel) cam.zoom = clamp(cam.zoom * (mouse.wheel > 0 ? 0.88 : 1.14), 0.22, 1.6);
    const lead = 0.6;
    cam.x += (ship.x + ship.vx * lead - cam.x) * Math.min(1, dt * 3);
    cam.y += (ship.y + ship.vy * lead - cam.y) * Math.min(1, dt * 3);
    mode.trajectory = predictTrajectory(list);
    updateParticles(mode.particles, dt);
    mode.toast = updateToast(mode.toast, dt);
    ageLog(survey, dt);

    if (checkEndings(survey)) {
      game.audio.thrust(0);
      game.setMode('ending');
    }
  };

  mode.toScreen = (x, y) => [(x - mode.camera.x) * mode.camera.zoom + game.w / 2, (y - mode.camera.y) * mode.camera.zoom + game.h / 2];
  mode.toWorld = (sx, sy) => [(sx - game.w / 2) / mode.camera.zoom + mode.camera.x, (sy - game.h / 2) / mode.camera.zoom + mode.camera.y];

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const t = mode.time;
    const z = mode.camera.zoom;
    const shake = game.shake ?? 0;
    drawBackdrop(ctx, mode.backdrop, mode.camera.x, mode.camera.y, w, h, t);
    ctx.save();
    if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    const list = bodies();
    const [cx, cy] = mode.toScreen(0, 0);
    const prompts = promptList();
    const hudBoxes = hudPanelBoxes(w, h, s, prompts);

    // Orbits and the gravity well (the jump limit).
    ctx.lineWidth = 1;
    if (star.comet) drawCometOrbit(ctx, star.comet, mode.toScreen);
    for (const b of list) {
      if (b.kind === 'derelict' || b.kind === 'comet') continue;
      const orbit = b.body.orbit;
      ctx.strokeStyle = b.kind === 'station' ? 'rgba(255,196,107,0.16)' : 'rgba(170,190,255,0.14)';
      ctx.beginPath();
      ctx.arc(cx, cy, orbit * z, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (!isGate) {
      ctx.setLineDash([10, 12]);
      ctx.strokeStyle = 'rgba(255,196,107,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, star.wellRadius * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      setFont(ctx, 11 * s, 700);
      ctx.fillStyle = 'rgba(255,196,107,0.6)';
      ctx.textAlign = 'center';
      ctx.fillText('JUMP LIMIT', cx, cy - star.wellRadius * z - 6);
      // The corona's edge (where the hull starts to burn): faint from afar, bright and labelled up close.
      const coronaR = cls.radius * 2.4;
      const close = Math.hypot(ship.x, ship.y) < coronaR * 1.5;
      const pulse = close ? 0.55 + 0.25 * Math.sin(t * 6) : 0.16;
      ctx.setLineDash([4, 8]);
      ctx.strokeStyle = `rgba(255,110,80,${pulse})`;
      ctx.lineWidth = close ? 2 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, coronaR * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (close) {
        ctx.fillStyle = `rgba(255,140,110,${pulse})`;
        ctx.fillText('CORONA · HULL BURNS', cx, cy + coronaR * z + 16);
      }
    }

    if (isGate) drawGate(ctx, cx, cy, cls.radius * z * 1.4, t, survey.coresHeld.length >= 4);
    else drawStar(ctx, cx, cy, cls.radius * z, cls.color, t, mode.flare.warn ? 0.6 + 0.4 * Math.sin(t * 20) : 0);

    // The belt's dust band: the zone where debris strikes the hull, readable before the first rock is near.
    if (star.belt) {
      const inner = (star.belt.radius - star.belt.width) * z, outer = (star.belt.radius + star.belt.width) * z;
      const band = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
      band.addColorStop(0, 'rgba(170,150,140,0)');
      band.addColorStop(0.5, 'rgba(185,160,145,0.16)');
      band.addColorStop(1, 'rgba(170,150,140,0)');
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2);
      ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
      ctx.fill();
    }
    for (const r of mode.belt) {
      const [sx, sy] = mode.toScreen(Math.cos(r.angle) * r.orbit, Math.sin(r.angle) * r.orbit);
      if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
      drawBeltRock(ctx, r, sx, sy, r.size * z, r.angle + Math.PI);
    }

    for (const b of list) {
      const [sx, sy] = mode.toScreen(b.x, b.y);
      const rr = b.r * z;
      if (sx < -rr * 3 || sy < -rr * 3 || sx > w + rr * 3 || sy > h + rr * 3) continue;
      if (b.kind === 'planet') {
        drawPlanet(ctx, b.body, sx, sy, Math.max(4, rr), Math.atan2(-b.y, -b.x));
        if (b.body.kind === 'gas') {
          ctx.strokeStyle = mode.skimming === b ? 'rgba(255,220,160,0.7)' : 'rgba(255,220,160,0.18)';
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.arc(sx, sy, rr * 1.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (b.kind === 'station') drawStation(ctx, sx, sy, Math.max(0.6, z * 1.1), t);
      else if (b.kind === 'comet') drawComet(ctx, sx, sy, Math.atan2(b.y, b.x), cometTailLength(b.body, Math.hypot(b.x, b.y)) * z, Math.max(6, 11 * z), t, b.body.scanned);
      else drawDerelict(ctx, sx, sy, Math.max(0.8, z * 1.3), t, b.body.scanned);
      // A body whose centre is off screen is named by its edge marker instead (same bounds as drawOffscreenMarkers).
      if (sx > -10 && sy > -10 && sx < w + 10 && sy < h + 10) drawBodyLabel(ctx, b, sx, sy, rr, s, hudBoxes);
    }

    drawWake(ctx, z);
    drawDriftPath(ctx, mode.trajectory, s);

    const [shx, shy] = mode.toScreen(ship.x, ship.y);
    drawScanBeam(ctx, shx, shy, t, s);
    drawParticles(ctx, mode.particles, mode.toScreen, z);
    drawMoth(ctx, shx, shy, ship.angle, Math.max(2.4, z * 3.65), t, Math.min(1.5, ship.thrust), mode.scan.active ? 1 : 0);
    ctx.restore();

    drawOffscreenMarkers(ctx, list, s);
    drawStatusPanel(ctx, survey, s, t);
    const logW = 430 * s;
    drawDiscoveryLog(ctx, survey, w - logW - 14 * s, 14 * s, logW, 7, s);
    drawMinimap(ctx, list, w - 214 * s, h - 214 * s, 200 * s, s);
    drawLocationTitle(ctx, star.name, `${cls.label} · day ${Math.floor(survey.day)} · speed ${Math.round(Math.hypot(ship.vx, ship.vy))}`, w, s);
    drawObjective(ctx, nextObjective(survey), 14 * s, 200 * s, 292 * s, s, t);
    drawPrompts(ctx, prompts, s, h);
    drawToast(ctx, mode.toast, w, h, s);
  };

  function promptList() {
    const dry = survey.fuel <= 0;
    const list = [['W / LMB', dry ? 'thrust (reserve cells, 30%)' : 'thrust', false], ['A D', 'turn  ·  S brake  ·  Shift boost', false]];
    if (dry) list.unshift(['', 'Tank dry: crawl to a gas giant, an ice world or a Lamp Station', true]);
    const tgt = mode.scan.target;
    if (tgt) list.push(['E / RMB', `hold to scan ${tgt.body.name}`, mode.scan.active]);
    if (mode.near) list.push(['L', `${mode.near.verb} ${mode.near.b.body.name}${mode.near.ok ? '' : ' (too fast)'}`, mode.near.ok]);
    if (mode.skimming) list.push(['~', `skimming ${mode.skimming.body.name}: +fuel`, true]);
    list.push(['M', Math.hypot(ship.x, ship.y) > star.wellRadius ? 'star chart — jump ready' : 'star chart (jump beyond the limit)', Math.hypot(ship.x, ship.y) > star.wellRadius]);
    list.push(['C', 'codex', false]);
    return list;
  }

  /**
   * Fills the wake with the coast that brought the Moth to where it is now: the same gravity run
   * backwards from its present position and velocity (used when a scene starts mid-flight).
   */
  mode.coastWakeBehind = () => {
    const list = bodies();
    const step = 1 / 30;
    let x = ship.x, y = ship.y, vx = ship.vx, vy = ship.vy;
    const past = [];
    for (let at = step; at <= WAKE_SECONDS; at += step) {
      const [gx, gy] = gravityAt(x, y, list);
      vx -= gx * step;
      vy -= gy * step;
      x -= vx * step;
      y -= vy * step;
      past.push([x, y, mode.time - at, 0]);
    }
    mode.wake = past.reverse();
  };

  /** The Moth's wake: where it has been over the last few seconds, sampled ~30 times a second. */
  function recordWake() {
    const last = mode.wake[mode.wake.length - 1];
    if (!last || mode.time - last[2] >= 1 / 30) mode.wake.push([ship.x, ship.y, mode.time, ship.thrust]);
    while (mode.wake.length && mode.time - mode.wake[0][2] > WAKE_SECONDS) mode.wake.shift();
  }

  /**
   * The wake as a glowing ribbon that thins and fades with age: amber where the drive burned,
   * violet where the Moth coasted. With the dashed drift path ahead it shows the curve the Moth flies.
   */
  function drawWake(ctx, z) {
    const pts = mode.wake.map(([x, y, at, thrust]) => [...mode.toScreen(x, y), Math.min(1, (mode.time - at) / WAKE_SECONDS), Math.min(1, thrust)]);
    pts.push([...mode.toScreen(ship.x, ship.y), 0, Math.min(1, ship.thrust)]);
    if (pts.length < 3) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const [width, alpha] of [[16, 0.08], [6, 0.22], [2, 0.6]]) {
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1, age, burn] = pts[i];
        const life = 1 - age;
        const col = [Math.round(175 + 80 * burn), Math.round(130 + 50 * burn), Math.round(255 - 140 * burn)];
        ctx.strokeStyle = rgba(col, alpha * life * life);
        ctx.lineWidth = Math.max(0.5, width * z * (0.35 + 0.65 * life));
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** The coasting path as a fading dashed line with a tick each second, ending in its time or what cuts it short. */
  function drawDriftPath(ctx, traj, s) {
    const pts = traj.pts.map(([x, y, secs]) => [...mode.toScreen(x, y), secs]);
    if (pts.length < 3) return;
    const danger = traj.hit !== null;
    const col = danger ? [255, 110, 90] : [255, 214, 150];
    ctx.save();
    ctx.lineWidth = 1.6 * s;
    ctx.setLineDash([6 * s, 5 * s]);
    for (let i = 1; i < pts.length; i++) {
      ctx.strokeStyle = rgba(col, 0.85 * (1 - (i / pts.length) * 0.7));
      ctx.beginPath();
      ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = rgba(col, 0.9);
    let nextTick = 1;
    for (const [x, y, secs] of pts) {
      if (secs < nextTick) continue;
      nextTick = Math.floor(secs) + 1;
      ctx.beginPath();
      ctx.arc(x, y, 2.4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // A warning sits where the path ends; a safe path is named a little way along it.
    const esecs = pts[pts.length - 1][2];
    const onScreen = pts.filter(([x, y]) => x > 30 * s && y > 30 * s && x < game.w - 30 * s && y < game.h - 30 * s);
    // A safe path is named about two Moth lengths out, clear of the plume and the scan beam.
    const [x0, y0] = pts[0];
    const anchor = danger ? onScreen[onScreen.length - 1] : onScreen.find(([x, y]) => Math.hypot(x - x0, y - y0) >= 190 * s);
    if (!anchor) { ctx.restore(); return; }
    const [ax, ay] = anchor;
    const label = danger ? `${traj.hit.label} in ${esecs.toFixed(1)} s` : `DRIFT PATH · ${Math.round(esecs)} s`;
    setFont(ctx, 11 * s, 700);
    ctx.textAlign = ax > game.w / 2 ? 'right' : 'left';
    shadowText(ctx, label, ax + (ctx.textAlign === 'left' ? 10 : -10) * s, ay + 4 * s, rgba(col, 0.95));
    ctx.restore();
  }

  /**
   * Screen boxes of the HUD panels drawn over the field (stores + NEXT, log, system map, key list):
   * a world label that would sit under one is left out rather than showing through the glass.
   */
  function hudPanelBoxes(w, h, s, prompts) {
    const logH = 40 * s + 24 * s * 7;
    const keysH = prompts.length * 24 * s + 12 * s;
    return [
      [14 * s, 14 * s, 292 * s, 252 * s],
      [w - 444 * s, 14 * s, 430 * s, logH],
      [w - 214 * s, h - 214 * s, 200 * s, 200 * s],
      [8 * s, h - 26 * s - prompts.length * 24 * s, 340 * s, keysH],
    ];
  }

  function drawBodyLabel(ctx, b, sx, sy, rr, s, hudBoxes) {
    let name, sub, color;
    const targeted = mode.scan.target && mode.scan.target.body === b.body;
    const mapping = targeted && mode.scan.active;
    if (b.kind === 'planet') {
      const p = b.body;
      // The chart already named it; what the scan adds is its kind and what lies on it.
      name = p.name;
      sub = p.scanned ? `${PLANET_KINDS[p.kind].label}${p.kind === 'gas' ? ` · fuel ${Math.round(p.skimReserve)}` : ''}${p.features.includes('core') && !survey.sector.cores[p.coreIndex].found ? ' · ECHO CORE' : ''}` : mapping ? 'unsurveyed · mapping the surface' : 'unsurveyed · scan to learn more';
      color = p.features.includes('core') && p.scanned ? '#7fffe0' : p.scanned ? UI.text : UI.amber;
    } else if (b.kind === 'station') {
      name = b.body.name; sub = 'fuel · repairs · upgrades'; color = UI.amber;
    } else if (b.kind === 'comet') {
      name = b.body.name; sub = b.body.scanned ? 'coma sampled' : 'scan the coma for fuel ice'; color = '#8fd8ff';
    } else {
      name = b.body.name; sub = b.body.scanned ? 'data recovered' : 'scan for its nav log'; color = '#ffb3e0';
    }
    ctx.textAlign = 'center';
    // Keep the label on screen when its body sits at the edge.
    setFont(ctx, 11 * s, 600);
    let half = ctx.measureText(sub).width / 2;
    setFont(ctx, 13 * s, 700);
    half = Math.max(half, ctx.measureText(name).width / 2) + 8 * s;
    const lx = Math.min(game.w - half, Math.max(half, sx));
    // Below the scan ring (radius + 14) when this world is the scan target.
    const ly = Math.min(game.h - 22 * s, sy + rr + (targeted ? 34 : 20) * s);
    // Text spans half - 8 either side of lx (half carries an 8 px margin for the edge clamp).
    const ink = half - 8 * s;
    const covered = hudBoxes.some(([bx, by, bw, bh]) => lx + ink > bx && lx - ink < bx + bw && ly + 18 * s > by && ly - 12 * s < by + bh);
    if (!covered) {
      shadowText(ctx, name, lx, ly, color);
      setFont(ctx, 11 * s, 600);
      shadowText(ctx, sub, lx, ly + 15 * s, UI.textDim);
    }
    if (mode.lock && mode.lock.body === b.body) {
      ctx.strokeStyle = UI.amber;
      ctx.lineWidth = 1.5;
      const k = rr + 10;
      for (let i = 0; i < 4; i++) {
        const a = mode.time * 0.8 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(sx, sy, k, a, a + 0.6);
        ctx.stroke();
      }
    }
  }

  /**
   * The scan maps the world from its north pole down as it runs: the mapped part carries a turning
   * grid of meridians and parallels, and a bright sweep band marks how far the scan has come.
   */
  function drawScanMapping(ctx, tx, ty, tr, prog, t) {
    const sy = ty - tr + prog * tr * 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(tx - tr, ty - tr, tr * 2, sy - (ty - tr));
    ctx.clip();
    ctx.fillStyle = 'rgba(111,247,216,0.08)';
    ctx.fillRect(tx - tr, ty - tr, tr * 2, tr * 2);
    ctx.strokeStyle = 'rgba(140,255,228,0.32)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      const rx = tr * Math.abs(Math.cos(((k / 6 + t * 0.04) % 1) * Math.PI));
      ctx.beginPath();
      ctx.ellipse(tx, ty, Math.max(0.5, rx), tr, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let j = -3; j <= 3; j++) {
      const y = ty + (tr * j) / 4;
      const half = Math.sqrt(Math.max(0, tr * tr - (y - ty) ** 2));
      ctx.beginPath();
      ctx.moveTo(tx - half, y);
      ctx.lineTo(tx + half, y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    ctx.clip();
    const band = ctx.createLinearGradient(0, sy - 16, 0, sy);
    band.addColorStop(0, 'rgba(111,247,216,0)');
    band.addColorStop(1, 'rgba(111,247,216,0.4)');
    ctx.fillStyle = band;
    ctx.fillRect(tx - tr, sy - 16, tr * 2, 16);
    ctx.fillStyle = 'rgba(210,255,244,0.85)';
    ctx.fillRect(tx - tr, sy - 1, tr * 2, 2);
    ctx.restore();
  }

  function drawScanBeam(ctx, shx, shy, t, s) {
    const tgt = mode.scan.target;
    if (!tgt) return;
    const [tx, ty] = mode.toScreen(tgt.x, tgt.y);
    const tr = tgt.r * mode.camera.zoom;
    const prog = mode.scan.progress;
    if (mode.scan.active) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ang = Math.atan2(ty - shy, tx - shx);
      const len = Math.hypot(tx - shx, ty - shy);
      ctx.translate(shx, shy);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, 'rgba(111,247,216,0.65)');
      g.addColorStop(1, 'rgba(111,247,216,0.15)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(len, -tr * 0.95);
      ctx.lineTo(len, tr * 0.95);
      ctx.closePath();
      ctx.fill();
      // A soft halo wider than the beam and a bright ray down its middle, so it reads as light.
      const halo = ctx.createLinearGradient(0, 0, len, 0);
      halo.addColorStop(0, 'rgba(111,247,216,0.22)');
      halo.addColorStop(1, 'rgba(111,247,216,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(len, -tr * 1.35);
      ctx.lineTo(len, tr * 1.35);
      ctx.closePath();
      ctx.fill();
      const ray = ctx.createLinearGradient(0, 0, len, 0);
      ray.addColorStop(0, 'rgba(235,255,250,0.9)');
      ray.addColorStop(1, 'rgba(235,255,250,0.1)');
      ctx.strokeStyle = ray;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(len - tr * 0.6, 0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(200,255,240,0.6)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        const ph = ((t * 1.8 + k / 3) % 1) * len;
        ctx.beginPath();
        ctx.arc(0, 0, ph, -tr / Math.max(ph, 1) * 0.9, tr / Math.max(ph, 1) * 0.9);
        ctx.stroke();
      }
      ctx.restore();
      drawScanMapping(ctx, tx, ty, tr, prog, t);
    }
    ctx.strokeStyle = 'rgba(111,247,216,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tx, ty, tr + 14, 0, Math.PI * 2);
    ctx.stroke();
    if (prog > 0) {
      ctx.strokeStyle = UI.teal;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(tx, ty, tr + 14, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();
      setFont(ctx, 14 * s, 800, true);
      ctx.textAlign = 'center';
      shadowText(ctx, `SCANNING ${Math.floor(prog * 100)}%`, tx, ty - tr - 22 * s, UI.teal);
    }
  }

  function drawOffscreenMarkers(ctx, list, s) {
    const { w, h } = game;
    const margin = 40 * s;
    const marks = [];
    for (const b of list) {
      const [sx, sy] = mode.toScreen(b.x, b.y);
      if (sx > -10 && sy > -10 && sx < w + 10 && sy < h + 10) continue;
      const a = Math.atan2(sy - h / 2, sx - w / 2);
      const ex = clamp(w / 2 + Math.cos(a) * w, margin, w - margin);
      let ey = clamp(h / 2 + Math.sin(a) * h, margin + 200 * s, h - margin);
      // Bottom corners belong to the prompt list (left) and the system map (right): ride up the side edge instead.
      if (ex < 345 * s || ex > w - 230 * s) ey = Math.min(ey, h - 240 * s);
      const important = b.kind === 'station' || (b.kind === 'comet' && !b.body.scanned) || (b.kind === 'planet' && !b.body.scanned) || (b.kind === 'planet' && b.body.features.includes('core'));
      marks.push({ b, a, ex, ey, important, d: Math.round(dist(ship.x, ship.y, b.x, b.y)) });
    }
    // Arrows that land within 44 px merge (the nearest important body is named, "+n" counts the rest);
    // a label steps toward the middle of the screen until it clears the labels already drawn.
    const groups = [];
    marks.sort((p, q) => (q.important - p.important) || (p.d - q.d));
    for (const m of marks) {
      const near = groups.find((g) => Math.hypot(g.ex - m.ex, g.ey - m.ey) < 44 * s);
      if (near) near.more += 1;
      else groups.push({ ...m, more: 0 });
    }
    const lineH = 16 * s;
    const placed = [];
    setFont(ctx, 11 * s, 600);
    ctx.textAlign = 'center';
    for (const g of groups) {
      ctx.save();
      ctx.translate(g.ex, g.ey);
      ctx.rotate(g.a);
      ctx.fillStyle = g.important ? UI.amber : 'rgba(200,210,255,0.5)';
      ctx.beginPath();
      ctx.moveTo(10 * s, 0); ctx.lineTo(-6 * s, -7 * s); ctx.lineTo(-6 * s, 7 * s); ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (!g.important) continue;
      const label = `${g.b.body.name}${g.b.kind === 'planet' && !g.b.body.scanned ? ' (unsurveyed)' : ''} · ${g.d}${g.more ? `  (+${g.more})` : ''}`;
      const half = ctx.measureText(label).width / 2 + 6 * s;
      const lx = clamp(g.ex - Math.cos(g.a) * 30 * s, half, w - half);
      let ly = g.ey - Math.sin(g.a) * 22 * s;
      const step = g.ey > h / 2 ? -lineH : lineH;
      const hits = () => placed.some((r) => Math.abs(r.x - lx) < r.half + half && Math.abs(r.y - ly) < lineH);
      for (let k = 0; k < 10 && hits(); k++) ly += step;
      placed.push({ x: lx, y: ly, half });
      shadowText(ctx, label, lx, ly, UI.text);
    }
  }

  function drawMinimap(ctx, list, x, y, size, s) {
    panel(ctx, x, y, size, size, { title: 'SYSTEM', titleSize: 11 * s });
    const cx = x + size / 2, cy = y + size / 2 + 8 * s;
    // Scaled to the outermost world or the jump limit, so the orbits fill the panel; a comet or the
    // Moth beyond that is clipped at the frame.
    const reach = Math.max(isGate ? 0 : star.wellRadius, ...list.filter((b) => b.kind === 'planet').map((b) => b.body.orbit));
    const k = (size * 0.38) / (reach || star.systemRadius);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 4 * s, y + 26 * s, size - 8 * s, size - 30 * s);
    ctx.clip();
    ctx.strokeStyle = 'rgba(170,190,255,0.18)';
    ctx.lineWidth = 1;
    for (const b of list) {
      if (b.kind !== 'planet') continue;
      ctx.beginPath();
      ctx.arc(cx, cy, b.body.orbit * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (!isGate) {
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(255,196,107,0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, star.wellRadius * k, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // The star with its glow, so the map reads as a system even at a glance.
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16 * s);
    glow.addColorStop(0, rgba(cls.color, 0.75));
    glow.addColorStop(1, rgba(cls.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 16 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.beginPath();
    ctx.arc(cx, cy, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(mode.time * 4);
    let surveyed = 0, worlds = 0;
    for (const b of list) {
      const px = cx + b.x * k, py = cy + b.y * k;
      if (b.kind !== 'planet') {
        ctx.fillStyle = b.kind === 'station' ? UI.amber : b.kind === 'derelict' ? '#ffb3e0' : '#8fd8ff';
        ctx.beginPath();
        ctx.arc(px, py, 2.5 * s, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      // Worlds in their own colours once surveyed; unsurveyed ones grey with a dashed ring.
      const p = b.body;
      const pr = (p.kind === 'gas' ? 6 : 4.5) * s;
      worlds++;
      if (p.scanned) {
        surveyed++;
        const pal = PLANET_KINDS[p.kind].palette;
        const disc = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, 0, px, py, pr);
        disc.addColorStop(0, rgba(pal[2], 1));
        disc.addColorStop(0.6, rgba(pal[1], 1));
        disc.addColorStop(1, rgba(pal[0], 1));
        ctx.fillStyle = disc;
      } else {
        ctx.fillStyle = 'rgba(150,156,180,0.9)';
      }
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      if (p.rings) {
        ctx.strokeStyle = 'rgba(240,220,190,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(px, py, pr * 1.8, pr * 0.55, -0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
      const hasCore = p.scanned && p.features.includes('core');
      const targeted = mode.scan.target && mode.scan.target.body === p;
      if (hasCore || targeted || !p.scanned) {
        ctx.strokeStyle = hasCore ? '#7fffe0' : targeted ? rgba([111, 247, 216], 0.5 + 0.5 * pulse) : 'rgba(200,210,255,0.5)';
        ctx.lineWidth = targeted ? 1.8 : 1;
        if (!p.scanned && !targeted) ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.arc(px, py, pr + (targeted ? 3 + pulse * 2 : 2.5) * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.fillStyle = UI.amber;
    ctx.save();
    ctx.translate(cx + ship.x * k, cy + ship.y * k);
    ctx.rotate(ship.angle);
    ctx.beginPath();
    ctx.moveTo(6 * s, 0); ctx.lineTo(-4 * s, -4 * s); ctx.lineTo(-4 * s, 4 * s); ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    setFont(ctx, 10 * s, 700);
    ctx.textAlign = 'right';
    ctx.fillStyle = surveyed === worlds ? '#7fffe0' : UI.textDim;
    ctx.fillText(`${surveyed}/${worlds} surveyed`, x + size - 10 * s, y + 18 * s);
  }

  return mode;
}
