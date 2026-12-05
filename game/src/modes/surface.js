// Planet surface: the rover leaves the landed Moth to reach survey sites on procedurally
// shaped terrain (relief, craters, seas, lava, acid, crevasses) under fog of war,
// racing its oxygen back to the lander.

import { createRng, hashSeed, fbm2, cellEdge, clamp, dist } from '../core/random.js';
import { PLANET_KINDS, FEATURES } from '../world/planets.js';
import { stats, collectSite, addLog, passDays, checkEndings, nextObjective } from '../world/survey.js';
import { drawRover, drawLander } from '../render/craft-art.js';
import { createParticles, emitSpark, emitBurst, emitText, updateParticles, drawParticles } from '../render/particles.js';
import { drawStatusPanel, drawDiscoveryLog, drawPrompts, drawLocationTitle, drawObjective, drawToast, updateToast, makeToast, ageLog } from '../render/hud.js';
import { UI, rgba, mixColor, setFont, shadowText, panel } from '../render/draw-kit.js';

const WORLD_W = 2400;
const WORLD_H = 1600;
const RES = 2;
const FOG_RES = 8;
const DAY_SECONDS = 40;
/** Ground camera magnification: the rover and the sites read at a glance, the fog keeps the rest a mystery. */
const ZOOM = 1.62;
/** Survey reach in world units: the rover works a site from beside it rather than parked on top of it. */
const SURVEY_RANGE = 62.0;

const SITE_STYLE = {
  minerals: { label: 'Ore vein', color: [255, 211, 138] },
  fuel: { label: 'Volatile ice', color: [143, 216, 255] },
  ruins: { label: 'Choir ruins', color: [201, 178, 255] },
  probe: { label: 'Lost probe', color: [255, 192, 160] },
  life: { label: 'Lantern-moss', color: [157, 255, 207] },
  core: { label: 'ECHO CORE', color: [127, 255, 224] },
};

/** Hazard codes in the terrain grid. */
const SAFE = 0, WATER = 1, BURN = 2;

/**
 * Lava colour: dark red at the bank, orange in the flow, near-white along the hot middle,
 * broken by plates of cooling crust (crust noise > 0.56) that thin out where the flow is hottest.
 */
function moltenColor(heat, crust) {
  let c = heat < 0.5 ? mixColor([196, 52, 18], [255, 140, 40], heat * 2) : mixColor([255, 140, 40], [255, 236, 160], (heat - 0.5) * 2);
  const plate = clamp((crust - 0.56) * 9, 0, 1) * (1 - heat * 0.85);
  if (plate > 0) c = mixColor(c, [74, 26, 18], plate * 0.85);
  return c;
}

/** Archipelago land by height above the sea (0.46): pale beach, green lowland, dark forest, bare highland. */
function islandColor(hgt) {
  const t = (hgt - 0.46) / 0.22;
  if (t < 0.08) return mixColor([206, 194, 146], [112, 156, 96], clamp(t / 0.08, 0, 1));
  if (t < 0.55) return mixColor([112, 156, 96], [46, 104, 68], (t - 0.08) / 0.47);
  return mixColor([46, 104, 68], [150, 146, 120], clamp((t - 0.55) / 0.45, 0, 1));
}

/** Acid lakes: pale sulphur shallows, deep green-lime water, flecks of foam drifting on top. */
function acidColor(hgt, foam) {
  const c = mixColor([222, 236, 120], [70, 150, 40], clamp((0.36 - hgt) / 0.06, 0, 1));
  return mixColor(c, [244, 255, 200], clamp((foam - 0.6) * 6, 0, 0.45));
}

function buildTerrain(planet) {
  const kind = planet.kind;
  const pal = PLANET_KINDS[kind].palette;
  const gw = WORLD_W / RES, gh = WORLD_H / RES;
  const height = new Float32Array(gw * gh);
  const hazard = new Uint8Array(gw * gh);
  // How deep into a hazard each cell is (0 = safe ground, 1 = fully inside), so its edge is painted soft.
  const soft = new Float32Array(gw * gh);
  // Molten worlds: how far a cell sits from the river bank toward its white-hot middle (0..1).
  const heat = new Float32Array(gw * gh);
  // Molten worlds: distance in noise units from a cell to the nearest river's centre line.
  const riverGap = new Float32Array(gw * gh);
  const rng = createRng(hashSeed(planet.seed, 5));
  const craters = [];
  const craterCount = kind === 'rocky' ? 26 : kind === 'ocean' || kind === 'verdant' ? 4 : 12;
  for (let i = 0; i < craterCount; i++) craters.push([rng.range(0, WORLD_W), rng.range(0, WORLD_H), rng.range(30, 140)]);
  const seed = planet.seed;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const x = gx * RES, y = gy * RES;
      let hgt = fbm2(seed, x / 420, y / 420, 4) + (fbm2(seed + 3, x / 64, y / 64, 2) - 0.5) * 0.07;
      if (kind === 'desert') hgt += Math.sin((x + y * 0.5) / 26 + hgt * 9) * 0.025;
      for (const [cx, cy, cr] of craters) {
        const d = Math.hypot(x - cx, y - cy) / cr;
        // Bowl plus a raised rim, continuous at d = 1 so the rim has no hard step.
        if (d < 1.3) hgt += d < 1 ? -0.12 * (1 - d * d) + 0.05 * d ** 4 : 0.05 * (1.3 - d) / 0.3;
      }
      const i = gy * gw + gx;
      height[i] = hgt;
      // Kinds with no hazard field stay at -Infinity: their ground is never tinted as hazard.
      let depth = -Infinity;
      if (kind === 'ocean') depth = (0.46 - hgt) / 0.012;
      else if (kind === 'lava') {
        riverGap[i] = Math.abs(fbm2(seed + 9, x / 300, y / 300, 3) - 0.5);
        depth = (0.028 - riverGap[i]) / 0.006;
      }
      else if (kind === 'toxic') depth = (0.36 - hgt) / 0.012;
      else if (kind === 'ice') depth = (0.012 - Math.abs(fbm2(seed + 4, x / 220, y / 220, 3) - 0.5)) / 0.004;
      // Ice rifts are narrow: their soft edge is spread wider so they read as blue chasms, not pixel lines.
      soft[i] = clamp((kind === 'ice' ? depth * 0.3 : depth) + 0.5, 0, 1);
      if (kind === 'lava') heat[i] = clamp(depth / 4, 0, 1);
      if (depth > 0) hazard[i] = kind === 'ocean' ? WATER : BURN;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = gw;
  canvas.height = gh;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(gw, gh);
  const d = img.data;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const i = gy * gw + gx;
      const hgt = height[i];
      const hl = height[Math.max(0, gy - 1) * gw + Math.max(0, gx - 1)];
      const hr = height[Math.min(gh - 1, gy + 1) * gw + Math.min(gw - 1, gx + 1)];
      const shade = clamp(0.78 + (hl - hr) * 26, 0.35, 1.35);
      let c = kind === 'ocean' ? islandColor(hgt) : hgt < 0.5 ? mixColor(pal[0], pal[1], clamp(hgt * 2, 0, 1)) : mixColor(pal[1], pal[2], clamp((hgt - 0.5) * 2.4, 0, 1));
      const grain = ((gx * 7919 + gy * 104729) % 17) / 17 - 0.5;
      // Lantern-moss: luminous patches with soft edges, lit from within.
      const moss = kind === 'verdant' ? clamp((fbm2(seed + 7, gx / 18, gy / 18, 2) - 0.6) * 10, 0, 1) : 0;
      if (soft[i] > 0) {
        const hc = kind === 'ocean' ? mixColor([10, 34, 86], [46, 172, 186], clamp((hgt - 0.3) / 0.16, 0, 1) ** 2)
          : kind === 'lava' ? moltenColor(heat[i], fbm2(seed + 21, gx / 14, gy / 14, 3)) : kind === 'toxic' ? acidColor(hgt, fbm2(seed + 13, gx / 7, gy / 7, 2))
          : kind === 'ice' ? mixColor([120, 196, 236], [10, 30, 84], soft[i]) : [40, 80, 150];
        c = mixColor(mixColor(c, [c[0] * 0.55, c[1] * 0.5, c[2] * 0.45], Math.min(1, soft[i] * 2)), hc, soft[i]);
      } else if (moss > 0) c = mixColor(c, [150, 255, 205], moss * 0.72);
      else if (kind === 'lava') c = mixColor(c, [255, 90, 30], clamp(0.06 - riverGap[i], 0, 0.06) * 8);
      let lit = shade + (1 - shade) * Math.max(soft[i], moss * 0.6);
      // Wind ripples on dune worlds: fine bands bent by the relief.
      if (kind === 'desert') lit *= 1 + 0.07 * Math.sin((gx + gy * 0.45) * RES / 9 + hgt * 40);
      // Molten worlds: the ground between the rivers is cooled basalt broken into plates, its wide
      // cracks still glowing (hotter near a river), fine seams dark.
      let ember = 0;
      if (kind === 'lava' && soft[i] === 0) {
        // Warped so the plates are irregular slabs, not a honeycomb.
        const wx = (fbm2(seed + 41, gx / 46, gy / 46, 2) - 0.5) * 1.1, wy = (fbm2(seed + 42, gx / 46, gy / 46, 2) - 0.5) * 1.1;
        const plates = cellEdge(seed + 31, gx / 34 + wx, gy / 34 + wy);
        const seams = cellEdge(seed + 37, gx / 11, gy / 11);
        const near = clamp(1 - riverGap[i] / 0.09, 0, 1);
        lit *= 1 - clamp(1 - seams / 0.07, 0, 1) * 0.32 - clamp(1 - Math.abs(plates - 0.11) / 0.05, 0, 1) * 0.22;
        const flicker = clamp((fbm2(seed + 43, gx / 22, gy / 22, 2) - 0.25) * 2.4, 0.45, 1);
        ember = clamp(1 - plates / 0.07, 0, 1) ** 1.4 * (0.4 + near * 0.6) * flicker;
      }
      d[i * 4] = clamp(c[0] * lit + grain * 10 + ember * 255, 0, 255);
      d[i * 4 + 1] = clamp(c[1] * lit + grain * 10 + ember * 110, 0, 255);
      d[i * 4 + 2] = clamp(c[2] * lit + grain * 10 + ember * 36, 0, 255);
      d[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Island stones and molten worlds' rocks are dark basalt, not the sea-blue or lava-orange of the world's palette.
  const stone = kind === 'ocean' ? [[62, 60, 54], [116, 110, 96], [196, 188, 166]] : kind === 'lava' ? [[26, 18, 18], [70, 48, 42], [150, 112, 96]] : pal;
  scatterBoulders(ctx, rng, hazard, gw, gh, stone);
  return { height, hazard, gw, gh, canvas };
}

/**
 * Boulders painted into the terrain image: angular stones rather than smooth balls, each with a
 * cast shadow, a dark lower-right flank, a sunlit upper-left face and, on the larger ones, a crack.
 */
function scatterBoulders(ctx, rng, hazard, gw, gh, pal) {
  const faceColor = mixColor(pal[0], pal[1], 0.45);
  const lightColor = mixColor(pal[2], [255, 244, 225], 0.12);
  const flankColor = mixColor(pal[0], [0, 0, 0], 0.45);
  for (let i = 0; i < 340; i++) {
    const x = rng.range(0, gw), y = rng.range(0, gh);
    if (hazard[Math.floor(y) * gw + Math.floor(x)] !== SAFE) continue;
    const r = rng.range(1.8, 7.5);
    const corners = 6 + Math.floor(rng.range(0, 4));
    const spin = rng.range(0, Math.PI * 2);
    const outline = [];
    for (let k = 0; k < corners; k++) {
      const a = spin + (k / corners) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const reach = r * rng.range(0.72, 1.12);
      outline.push([x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.8]);
    }
    // Shadow first, offset away from the light.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    traceStone(ctx, outline, r * 0.55, r * 0.5);
    ctx.fill();
    ctx.save();
    traceStone(ctx, outline, 0, 0);
    ctx.fillStyle = rgba(flankColor);
    ctx.fill();
    ctx.clip();
    // The same outline nudged toward the light twice: face, then highlight; the flank stays lower right.
    ctx.fillStyle = rgba(faceColor);
    traceStone(ctx, outline, -r * 0.18, -r * 0.16);
    ctx.fill();
    ctx.fillStyle = rgba(lightColor, 0.75);
    traceStone(ctx, outline, -r * 0.42, -r * 0.4);
    ctx.fill();
    if (r >= 3.5) {
      // A crack zig-zags from the left shoulder across the top to the lower right.
      const crack = [
        [-0.5, rng.range(-0.3, 0.2)],
        [rng.range(-0.1, 0.2), rng.range(-0.1, 0.2)],
        [0.3, 0.55],
      ];
      ctx.strokeStyle = rgba(flankColor, 0.8);
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      crack.forEach(([cx, cy], k) => (k ? ctx.lineTo(x + cx * r, y + cy * r) : ctx.moveTo(x + cx * r, y + cy * r)));
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Path of a stone's outline shifted by (dx, dy). */
function traceStone(ctx, outline, dx, dy) {
  ctx.beginPath();
  outline.forEach(([px, py], k) => (k ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)));
  ctx.closePath();
}

/**
 * Wheel ruts behind the rover: two pressed bands at the wheel gauge (half-gauge `side`, band
 * `width`) with a faint pale lip of thrown-up soil. The track is cut into runs of drivable ground
 * (lava and water keep no ruts); each run is stroked as one path so the bands stay smooth, and
 * runs further back in the track are fainter, so the newest ruts lead into the rover's wheels.
 */
function drawRuts(ctx, terrain, tracks, side, width) {
  const n = tracks.length;
  if (n < 2) return;
  const runs = [];
  let run = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = tracks[i];
    const prev = tracks[i - 1];
    const broken = terrainAt(terrain, x, y).hazard !== SAFE || (prev && dist(prev[0], prev[1], x, y) > 60);
    if (broken || run.length >= 24) {
      if (run.length > 1) runs.push({ points: run, end: i });
      run = broken ? [] : [run[run.length - 1]];
    }
    if (!broken) run.push(tracks[i]);
  }
  if (run.length > 1) runs.push({ points: run, end: n });
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  for (const { points, end } of runs) {
    const fade = 0.3 + 0.7 * clamp((end + 160 - n) / 160, 0, 1);
    for (const s of [-side, side]) {
      ctx.beginPath();
      points.forEach(([x, y, a], k) => {
        const px = x - Math.sin(a) * s, py = y + Math.cos(a) * s;
        if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      });
      ctx.strokeStyle = `rgba(255,236,206,${0.1 * fade})`;
      ctx.lineWidth = width + 4;
      ctx.stroke();
      ctx.strokeStyle = `rgba(14,9,7,${0.48 * fade})`;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function terrainAt(terrain, x, y) {
  const gx = clamp(Math.floor(x / RES), 0, terrain.gw - 1), gy = clamp(Math.floor(y / RES), 0, terrain.gh - 1);
  const i = gy * terrain.gw + gx;
  return { h: terrain.height[i], hazard: terrain.hazard[i] };
}

function findSafeSpot(terrain, rng, x0, y0, minR, maxR) {
  for (let tries = 0; tries < 400; tries++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(minR, maxR);
    const x = x0 + Math.cos(a) * r, y = y0 + Math.sin(a) * r;
    // A spot past the mapped ground is drawn again, not pinned to the edge of the map.
    if (x < 120 || y < 120 || x > WORLD_W - 120 || y > WORLD_H - 120) continue;
    let ok = true;
    for (let k = 0; k < 8 && ok; k++) {
      const ka = (k / 8) * Math.PI * 2;
      if (terrainAt(terrain, x + Math.cos(ka) * 40, y + Math.sin(ka) * 40).hazard !== SAFE) ok = false;
    }
    if (ok) return [x, y];
  }
  return [x0, y0];
}

function placeSites(planet, terrain, lander) {
  const rng = createRng(hashSeed(planet.seed, 61));
  const kinds = planet.features.map((f) => FEATURES[f].site).filter(Boolean);
  kinds.push('minerals');
  if (rng.chance(0.5)) kinds.push('minerals');
  const counts = {};
  return kinds.map((kind) => {
    counts[kind] = (counts[kind] ?? -1) + 1;
    const [x, y] = findSafeSpot(terrain, rng, lander.x, lander.y, kind === 'core' ? 650 : 260, kind === 'core' ? 950 : 880);
    return { id: `${kind}-${counts[kind]}`, kind, x, y, amount: rng.int(26, 60) };
  });
}

export function createSurfaceMode(game, opts) {
  const survey = game.survey;
  const planet = opts.planet;
  const def = PLANET_KINDS[planet.kind];
  const terrain = buildTerrain(planet);
  const rng = createRng(hashSeed(planet.seed, 13));
  const [lx, ly] = findSafeSpot(terrain, rng, WORLD_W / 2, WORLD_H / 2, 0, 300);
  const lander = { x: lx, y: ly };
  const sites = placeSites(planet, terrain, lander);
  const fog = document.createElement('canvas');
  fog.width = WORLD_W / FOG_RES;
  fog.height = WORLD_H / FOG_RES;
  const fogCtx = fog.getContext('2d', { willReadFrequently: true });
  // Unexplored ground stays readable as a dim place; only what the rover has seen is lit.
  fogCtx.fillStyle = 'rgba(4,6,16,0.66)';
  fogCtx.fillRect(0, 0, fog.width, fog.height);

  const st0 = stats(survey);
  const mode = {
    name: 'surface',
    planet,
    rover: { x: lander.x + 50, y: lander.y + 10, angle: 0, speed: 0 },
    lander,
    sites,
    o2: opts.o2 ?? st0.o2Max,
    time: 0,
    particles: createParticles(),
    tracks: [],
    surveying: null,
    toast: makeToast(`LANDED: ${planet.name.toUpperCase()}`, `${def.label} · ${sites.filter((s) => !planet.sitesTaken.includes(s.id)).length} survey sites · air for ${Math.round(st0.o2Max)} s`, UI.amber, 4),
    camera: { x: lander.x, y: lander.y },
    hazardCooldown: 0,
    lore: null,
  };
  planet.landed = true;
  if (!planet.scanned) addLog(survey, 'jump', `Landed blind on ${planet.name} (unsurveyed: sites hidden)`);

  function revealFog(x, y, r) {
    fogCtx.save();
    fogCtx.globalCompositeOperation = 'destination-out';
    const g = fogCtx.createRadialGradient(x / FOG_RES, y / FOG_RES, 0, x / FOG_RES, y / FOG_RES, r / FOG_RES);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    fogCtx.fillStyle = g;
    fogCtx.beginPath();
    fogCtx.arc(x / FOG_RES, y / FOG_RES, r / FOG_RES, 0, Math.PI * 2);
    fogCtx.fill();
    fogCtx.restore();
  }
  revealFog(lander.x, lander.y, 380);
  mode.revealFog = revealFog;
  /** True where the ground is lava, acid or water rather than drivable land. */
  mode.isHazard = (x, y) => terrainAt(terrain, x, y).hazard !== SAFE;

  const stormy = planet.features.includes('storms');

  function liftOff(reason) {
    game.audio.thrust(0);
    if (reason) addLog(survey, 'danger', reason);
    passDays(survey, 0.3);
    if (checkEndings(survey)) game.setMode('ending');
    else game.setMode('flight', { from: { kind: 'planet', body: planet } });
  }

  mode.update = (dt) => {
    const input = game.input;
    const rover = mode.rover;
    const st = stats(survey);
    mode.time += dt;
    mode.hazardCooldown -= dt;
    passDays(survey, dt / DAY_SECONDS);

    let throttle = 0, steer = 0;
    if (input.down('w', 'ArrowUp')) throttle = 1;
    if (input.down('s', 'ArrowDown')) throttle = -0.6;
    if (input.down('a', 'ArrowLeft')) steer = -1;
    if (input.down('d', 'ArrowRight')) steer = 1;
    if (input.mouse.left && !opts.frozen) {
      const [wx, wy] = mode.toWorld(input.mouse.x, input.mouse.y);
      const want = Math.atan2(wy - rover.y, wx - rover.x);
      const diff = ((want - rover.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      steer = clamp(diff * 3, -1, 1);
      if (dist(wx, wy, rover.x, rover.y) > 30) throttle = Math.abs(diff) < 1.2 ? 1 : 0.3;
    }
    const here = terrainAt(terrain, rover.x, rover.y);
    const ahead = terrainAt(terrain, rover.x + Math.cos(rover.angle) * 14, rover.y + Math.sin(rover.angle) * 14);
    const slope = (ahead.h - here.h) * 60;
    const maxSpeed = 150 * clamp(1 - slope * 0.9, 0.35, 1.25);
    rover.speed += (throttle * maxSpeed - rover.speed) * Math.min(1, dt * 2.5);
    rover.angle += steer * dt * 2.6 * clamp(Math.abs(rover.speed) / 60, 0.4, 1);
    let nx = rover.x + Math.cos(rover.angle) * rover.speed * dt;
    let ny = rover.y + Math.sin(rover.angle) * rover.speed * dt;
    if (terrainAt(terrain, nx, ny).hazard === WATER) {
      nx = rover.x; ny = rover.y; rover.speed *= -0.3;
      if (!mode.toast) mode.toast = makeToast('SHORELINE', 'The rover cannot ford open water', UI.danger, 1.6);
    }
    rover.x = clamp(nx, 20, WORLD_W - 20);
    rover.y = clamp(ny, 20, WORLD_H - 20);
    game.audio.thrust(Math.abs(rover.speed) / 150 * 0.18);

    if (Math.abs(rover.speed) > 20) {
      const last = mode.tracks[mode.tracks.length - 1];
      if (!last || dist(last[0], last[1], rover.x, rover.y) > 8) mode.tracks.push([rover.x, rover.y, rover.angle]);
      if (mode.tracks.length > 600) mode.tracks.shift();
      if (Math.random() < 0.4) emitSpark(mode.particles, rover.x - Math.cos(rover.angle) * 12, rover.y - Math.sin(rover.angle) * 12, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 0.8, mixColor(def.palette[1], [255, 255, 255], 0.3), 3);
    }
    revealFog(rover.x, rover.y, 300);

    // Air and hazards.
    mode.o2 -= dt * (stormy ? 1.7 : 1);
    if (terrainAt(terrain, rover.x, rover.y).hazard === BURN) {
      survey.hull = Math.max(0, survey.hull - 12 * dt);
      game.shake = Math.min(6, game.shake + 0.5);
      if (mode.hazardCooldown <= 0) {
        mode.hazardCooldown = 3;
        mode.toast = makeToast('HAZARD', planet.kind === 'lava' ? 'Molten rock is cooking the rover' : planet.kind === 'ice' ? 'Crevasse: the hull is grinding ice' : 'Acid pools are eating the hull', UI.danger, 2);
        game.audio.alarm();
      }
    }
    if (planet.features.includes('vents') && Math.random() < dt * 0.15) {
      emitBurst(mode.particles, rover.x + (Math.random() - 0.5) * 300, rover.y + (Math.random() - 0.5) * 300, [255, 120, 60], 16, 60);
    }
    if (mode.o2 <= 0) {
      survey.hull = Math.max(0, survey.hull - 25);
      liftOff(`Rover air ran out on ${planet.name}: emergency recall (-25 hull)`);
      return;
    }

    // Sites: drive up and hold E to survey.
    const near = sites.find((site) => !planet.sitesTaken.includes(site.id) && dist(site.x, site.y, rover.x, rover.y) < SURVEY_RANGE);
    if (near && (input.down('e') || input.mouse.right)) {
      if (!mode.surveying || mode.surveying.site !== near) mode.surveying = { site: near, progress: 0 };
      mode.surveying.progress += dt / 1.1;
      if (Math.random() < 0.6) emitSpark(mode.particles, near.x + (Math.random() - 0.5) * 40, near.y + (Math.random() - 0.5) * 40, 0, -40, 0.6, SITE_STYLE[near.kind].color, 2.5);
      if (mode.surveying.progress >= 1) {
        const res = collectSite(survey, planet, near);
        mode.surveying = null;
        if (res) {
          emitBurst(mode.particles, near.x, near.y, SITE_STYLE[near.kind].color, res.core ? 70 : 34, res.core ? 260 : 150);
          emitText(mode.particles, near.x, near.y - 30, res.text, res.color, 2.6);
          game.audio.discovery(!!res.core);
          if (res.lore) mode.lore = { ...res.lore, t: 0 };
          // collectSite filed the find as the newest log line; its pay goes on the banner's badge.
          const paid = survey.log[0]?.value ?? 0;
          mode.toast = makeToast(res.core ? 'ECHO CORE RECOVERED' : 'SITE SURVEYED', res.text, res.color, res.core ? 5 : 3.5, res.core ? planet : null, paid > 0 ? `+${paid} ⟡` : null);
        }
      }
    } else if (mode.surveying) mode.surveying = null;

    const atLander = dist(lander.x, lander.y, rover.x, rover.y) < 60;
    if (atLander && input.hit('l', 'e') && !near) {
      liftOff(null);
      return;
    }
    if (input.hit('c')) {
      game.setMode('codex', { returnTo: mode });
      return;
    }
    if (mode.lore) {
      mode.lore.t += dt;
      if (mode.lore.t > 9 || input.hit(' ')) mode.lore = null;
    }

    // Weather drift.
    const drift = planet.kind === 'ice' ? [240, 248, 255] : planet.kind === 'lava' ? [255, 140, 60] : planet.kind === 'verdant' ? [180, 255, 220] : mixColor(def.palette[2], [255, 255, 255], 0.3);
    for (let i = 0; i < (stormy ? 4 : 1); i++) {
      emitSpark(mode.particles, mode.camera.x + (Math.random() - 0.5) * game.w * 1.2, mode.camera.y + (Math.random() - 0.5) * game.h * 1.2, (stormy ? 220 : 30) + Math.random() * 20, (planet.kind === 'lava' ? -30 : 15) + Math.random() * 10, 1.8, drift, stormy ? 1.6 : 2);
    }

    mode.camera.x += (rover.x - mode.camera.x) * Math.min(1, dt * 4);
    mode.camera.y += (rover.y - mode.camera.y) * Math.min(1, dt * 4);
    // Never show past the edge of the mapped ground.
    const halfW = game.w / (2 * ZOOM), halfH = game.h / (2 * ZOOM);
    mode.camera.x = clamp(mode.camera.x, Math.min(halfW, WORLD_W / 2), Math.max(WORLD_W - halfW, WORLD_W / 2));
    mode.camera.y = clamp(mode.camera.y, Math.min(halfH, WORLD_H / 2), Math.max(WORLD_H - halfH, WORLD_H / 2));
    mode.near = near;
    mode.atLander = atLander;
    updateParticles(mode.particles, dt);
    mode.toast = updateToast(mode.toast, dt);
    ageLog(survey, dt);
    if (checkEndings(survey)) game.setMode('ending');
  };

  mode.toScreen = (x, y) => [(x - mode.camera.x) * ZOOM + game.w / 2, (y - mode.camera.y) * ZOOM + game.h / 2];
  mode.toWorld = (sx, sy) => [(sx - game.w / 2) / ZOOM + mode.camera.x, (sy - game.h / 2) / ZOOM + mode.camera.y];
  // Inside the world layer the canvas transform already maps ground metres to pixels.
  const atGround = (x, y) => [x, y];

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const t = mode.time;
    ctx.fillStyle = '#020309';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    if (game.shake > 0.2) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    ctx.translate(w / 2, h / 2);
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-mode.camera.x, -mode.camera.y);
    const ox = 0, oy = 0;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrain.canvas, ox, oy, WORLD_W, WORLD_H);

    // Glow pulses over hot hazards.
    if (planet.kind === 'lava' || planet.kind === 'verdant') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.12 + 0.08 * Math.sin(t * 2);
      ctx.drawImage(terrain.canvas, ox, oy, WORLD_W, WORLD_H);
      ctx.restore();
    }

    // Drawn at 2.2x: big enough to read, small enough to leave the site beside it in view.
    const roverScale = 2.2;
    drawRuts(ctx, terrain, mode.tracks, 8.5 * roverScale, 4.8 * roverScale);

    for (const site of sites) {
      const [sx, sy] = atGround(site.x, site.y);
      const taken = planet.sitesTaken.includes(site.id);
      drawSite(ctx, site, sx, sy, t, taken);
    }
    const [lsx, lsy] = atGround(lander.x, lander.y);
    drawLander(ctx, lsx, lsy, 1.6, t);

    const [rsx, rsy] = atGround(mode.rover.x, mode.rover.y);
    drawRover(ctx, rsx, rsy, mode.rover.angle, roverScale, t, Math.abs(mode.rover.speed) > 10);
    drawParticles(ctx, mode.particles, atGround, 1);

    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fog, ox, oy, WORLD_W, WORLD_H);
    // Signals of sites the orbital scan already revealed show through the fog.
    if (planet.scanned) {
      for (const site of sites) {
        if (planet.sitesTaken.includes(site.id)) continue;
        const [sx, sy] = atGround(site.x, site.y);
        const c = SITE_STYLE[site.kind].color;
        const pr = 10 + ((t * 30) % 30);
        ctx.strokeStyle = rgba(c, 1 - ((t * 30) % 30) / 30);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, pr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Atmosphere tint and vignette.
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, def.atmo ? rgba(mixColor(def.atmo, [0, 0, 0], 0.7), 0.6) : 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    drawSiteMarkers(ctx, s);
    drawStatusPanel(ctx, survey, s, t, { o2: Math.max(0, mode.o2) });
    const logW = 430 * s;
    drawDiscoveryLog(ctx, survey, w - logW - 14 * s, 14 * s, logW, 6, s);
    drawSiteList(ctx, w - 284 * s, h - 14 * s, 270 * s, s);
    drawLocationTitle(ctx, planet.name, `${def.label} · surface survey · day ${Math.floor(survey.day)}`, w, s);
    drawObjective(ctx, nextObjective(survey, planet), 14 * s, 228 * s, 292 * s, s, t);
    const prompts = [['W A S D / LMB', 'drive the rover', false]];
    if (mode.near) prompts.push(['E (hold)', `survey ${SITE_STYLE[mode.near.kind].label}`, true]);
    if (mode.atLander) prompts.push(['L', 'lift off to orbit', true]);
    else prompts.push(['', `lander ${Math.round(dist(lander.x, lander.y, mode.rover.x, mode.rover.y))} m: return before the air runs out`, mode.o2 < 15]);
    drawPrompts(ctx, prompts, s, h);
    if (mode.surveying) {
      const [sx, sy] = mode.toScreen(mode.surveying.site.x, mode.surveying.site.y);
      ctx.strokeStyle = UI.teal;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, 34 * ZOOM, -Math.PI / 2, -Math.PI / 2 + mode.surveying.progress * Math.PI * 2);
      ctx.stroke();
    }
    drawToast(ctx, mode.toast, w, h, s);
    if (mode.lore) drawLore(ctx, w, h, s);
  };

  function drawSite(ctx, site, sx, sy, t, taken) {
    const c = SITE_STYLE[site.kind].color;
    ctx.save();
    ctx.translate(sx, sy);
    if (!taken) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 46);
      g.addColorStop(0, rgba(c, 0.45));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = taken ? 'rgba(120,120,130,0.6)' : rgba(c, 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    switch (site.kind) {
      case 'ruins':
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.fillRect(Math.cos(a) * 16 - 3, Math.sin(a) * 16 - 7, 6, 14);
        }
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
        break;
      case 'core': {
        // A Choir cradle: three standing shards around the floating core, which hums with a slow pulse.
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.5;
          ctx.save();
          ctx.translate(Math.cos(a) * 24, Math.sin(a) * 24);
          ctx.rotate(a + Math.PI / 2);
          ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        if (!taken) {
          ctx.strokeStyle = rgba(c, 0.5 + 0.3 * Math.sin(t * 3));
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, 30 + 4 * Math.sin(t * 3), 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(0,0,0,0.6)';
          ctx.lineWidth = 1.5;
        }
        ctx.rotate(t);
        ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(12, 0); ctx.lineTo(0, 18); ctx.lineTo(-12, 0); ctx.closePath();
        ctx.fill(); ctx.stroke();
        if (!taken) {
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(5, 0); ctx.lineTo(0, 4); ctx.lineTo(-4, -2); ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'life':
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9;
          ctx.beginPath(); ctx.arc(Math.cos(a) * 11, Math.sin(a) * 11, 4 + (i % 3), 0, Math.PI * 2); ctx.fill();
        }
        break;
      case 'probe':
        ctx.rotate(0.6);
        ctx.fillRect(-10, -4, 20, 8);
        ctx.fillRect(-2, -14, 4, 28);
        break;
      case 'fuel':
        for (let i = 0; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(-14 + i * 8, 8); ctx.lineTo(-10 + i * 8, -10 - (i % 2) * 5); ctx.lineTo(-6 + i * 8, 8); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        break;
      default:
        for (let i = 0; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(-12 + i * 7, 6); ctx.lineTo(-8 + i * 7, -8); ctx.lineTo(-3 + i * 7, 6); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
    }
    ctx.restore();
  }

  function siteKnown(site) {
    return planet.scanned || fogCleared(site);
  }

  function fogCleared(site) {
    const p = fogCtx.getImageData(Math.floor(site.x / FOG_RES), Math.floor(site.y / FOG_RES), 1, 1).data;
    return p[3] < 128;
  }

  function drawSiteMarkers(ctx, s) {
    const { w, h } = game;
    const arrows = [];
    for (const site of sites) {
      if (planet.sitesTaken.includes(site.id) || !siteKnown(site)) continue;
      const [sx, sy] = mode.toScreen(site.x, site.y);
      const c = SITE_STYLE[site.kind].color;
      // A site under a HUD panel counts as off screen, so it gets a readable edge arrow instead of a hidden label.
      const listTop = h - 14 * s - (44 + sites.length * 22) * s;
      const underHud = (sx > w - 450 * s && sy < 230 * s) || (sx < 320 * s && sy < 240 * s)
        || (sx > w - 300 * s && sy > listTop - 20 * s) || (sx < 420 * s && sy > h - 110 * s);
      const on = sx > 0 && sy > 0 && sx < w && sy < h && !underHud;
      const d = Math.round(dist(site.x, site.y, mode.rover.x, mode.rover.y));
      if (on) {
        setFont(ctx, 13 * s, 700);
        ctx.textAlign = 'center';
        // Both lines sit above the survey ring (radius 34 world units), clear of its stroke.
        shadowText(ctx, SITE_STYLE[site.kind].label, sx, sy - 34 * ZOOM - 19 * s, rgba(c, 1));
        setFont(ctx, 11 * s, 600);
        shadowText(ctx, `${d} m`, sx, sy - 34 * ZOOM - 5 * s, UI.textDim);
      } else {
        const a = Math.atan2(sy - h / 2, sx - w / 2);
        // Edge arrows stay between the top panels and the prompt list, and above the site list on the right.
        const ex = clamp(w / 2 + Math.cos(a) * w, 30 * s, w - 30 * s);
        // On the left the status panel and the NEXT plate reach down to 280 px.
        const ey = clamp(h / 2 + Math.sin(a) * h, (ex < 330 * s ? 300 : 230) * s, ex > w - 320 * s ? listTop - 26 * s : h - 150 * s);
        arrows.push({ site, a, ex, ey, d, c });
      }
    }
    drawEdgeArrows(ctx, arrows, s);
  }

  /** Off-screen sites as arrows on the screen edge; close arrows merge and labels never overlap. */
  function drawEdgeArrows(ctx, arrows, s) {
    const { w, h } = game;
    const groups = [];
    for (const ar of arrows.sort((p, q) => p.d - q.d)) {
      const near = groups.find((g) => Math.hypot(g.ex - ar.ex, g.ey - ar.ey) < 44 * s);
      if (near) near.more += 1;
      else groups.push({ ...ar, more: 0 });
    }
    const lineH = 16 * s;
    const placed = [];
    setFont(ctx, 11 * s, 700);
    ctx.textAlign = 'center';
    for (const g of groups) {
      ctx.save();
      ctx.translate(g.ex, g.ey);
      ctx.rotate(g.a);
      ctx.fillStyle = rgba(g.c, 1);
      ctx.beginPath();
      ctx.moveTo(11 * s, 0); ctx.lineTo(-6 * s, -7 * s); ctx.lineTo(-6 * s, 7 * s); ctx.closePath();
      ctx.fill();
      ctx.restore();
      const label = `${SITE_STYLE[g.site.kind].label} ${g.d} m${g.more ? `  (+${g.more})` : ''}`;
      const half = ctx.measureText(label).width / 2 + 6 * s;
      let lx = clamp(g.ex - Math.cos(g.a) * 34 * s, half, w - half);
      let ly = g.ey - Math.sin(g.a) * 18 * s;
      // A label level with its arrow on a side edge sits wholly inside it, never across the arrowhead.
      if (Math.abs(ly - g.ey) < lineH) {
        if (Math.cos(g.a) > 0.5) lx = Math.min(lx, g.ex - 14 * s - half);
        else if (Math.cos(g.a) < -0.5) lx = Math.max(lx, g.ex + 14 * s + half);
      }
      // Step a label toward the middle of the screen until it clears every label already drawn.
      const step = g.ey > h / 2 ? -lineH : lineH;
      const hits = () => placed.some((r) => Math.abs(r.x - lx) < r.half + half && Math.abs(r.y - ly) < lineH);
      for (let k = 0; k < 10 && hits(); k++) ly += step;
      placed.push({ x: lx, y: ly, half });
      shadowText(ctx, label, lx, ly, rgba(g.c, 1));
    }
  }

  function drawSiteList(ctx, x, bottom, w, s) {
    const rows = sites.length;
    const h = (44 + rows * 22) * s;
    const y = bottom - h;
    panel(ctx, x, y, w, h, { title: `SURVEY SITES · ${planet.scanned ? 'orbital scan' : 'no scan: explore'}`, titleSize: 12 * s });
    sites.forEach((site, i) => {
      const ry = y + 48 * s + i * 22 * s;
      const taken = planet.sitesTaken.includes(site.id);
      const known = siteKnown(site);
      const c = SITE_STYLE[site.kind].color;
      ctx.fillStyle = taken ? 'rgba(150,150,160,0.6)' : rgba(c, known ? 1 : 0.35);
      ctx.beginPath();
      ctx.arc(x + 18 * s, ry - 4 * s, 5 * s, 0, Math.PI * 2);
      ctx.fill();
      setFont(ctx, 13 * s, 600);
      ctx.textAlign = 'left';
      ctx.fillStyle = taken ? UI.textDim : known ? UI.text : 'rgba(214,224,255,0.4)';
      ctx.fillText(known || taken ? SITE_STYLE[site.kind].label : 'Unknown signal', x + 32 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = taken ? UI.teal : UI.textDim;
      ctx.fillText(taken ? 'surveyed' : known ? `${Math.round(dist(site.x, site.y, mode.rover.x, mode.rover.y))} m` : '?', x + w - 12 * s, ry);
    });
  }

  function drawLore(ctx, w, h, s) {
    const bw = 620 * s, bh = 150 * s;
    const x = w / 2 - bw / 2, y = h / 2 + 60 * s;
    ctx.save();
    ctx.globalAlpha = Math.min(1, mode.lore.t * 2, (9 - mode.lore.t) * 2);
    panel(ctx, x, y, bw, bh, { fill: 'rgba(16,10,36,0.92)', edge: UI.violet, title: `CHOIR INSCRIPTION · ${mode.lore.title.toUpperCase()}`, titleColor: UI.violet, titleSize: 14 * s });
    setFont(ctx, 16 * s, 500);
    ctx.fillStyle = '#efe8ff';
    ctx.textAlign = 'left';
    const words = mode.lore.text.split(' ');
    let line = '', ly = y + 56 * s;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > bw - 40 * s) {
        ctx.fillText(line, x + 20 * s, ly);
        ly += 22 * s;
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    ctx.fillText(line, x + 20 * s, ly);
    ctx.restore();
  }

  return mode;
}
