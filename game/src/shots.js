// Screenshot staging (?shot=<scene>&seed=<n>): plays a survey forward with the game's own
// rules (jumps, scans, site surveys) to a mid-run state, then opens the requested scene and
// holds the keys a player would hold there. Used for the entry's screenshots.

import { createSurvey, currentStar, completeScan, performJump, jumpBlocker, collectSite, stats, buyUpgrade, declareVictory, plotCourse } from './world/survey.js';
import { FEATURES, PLANET_KINDS } from './world/planets.js';
import { makeComet } from './world/comets.js';

/** Where the cover's comet rounds its star, in screen pixels of the 1280x800 shot. */
const COMET_AT = [385, 150];
/** Where the cover's Moth starts its burn: [behind, to the left of] its framed spot, in world units. */
const SHIP_LEAD = [96, -40];

/**
 * Swings a comet's orbit so that, `lead` seconds from now, it rounds the star at its perihelion
 * at world point (hx, hy), its tails at their longest.
 */
function cometAtPerihelion(star, hx, hy, lead) {
  const c = star.comet ?? (star.comet = makeComet(star, true));
  const q = Math.hypot(hx, hy);
  const aph = Math.max(star.systemRadius * 1.1, q * 3);
  c.a = (q + aph) / 2;
  c.e = (aph - q) / (aph + q);
  c.omega = Math.atan2(hy, hx);
  c.anomaly = Math.PI * 2 - Math.abs(c.motion) * lead;
}

/** Flies an eastward survey for a number of jumps, scanning every world on the way. */
function playForward(survey, jumps) {
  for (let i = 0; i < jumps; i++) {
    const here = currentStar(survey);
    for (const p of here.planets) completeScan(survey, p);
    const options = survey.sector.stars.filter((s) => !s.visited && !s.special && jumpBlocker(survey, s) === null);
    if (!options.length) break;
    options.sort((a, b) => b.x - a.x);
    performJump(survey, options[Math.min(1, options.length - 1)]);
    survey.fuel = Math.min(stats(survey).fuelMax, survey.fuel + 30);
  }
}

/** Flies the fewest jumps to a target star (each hop inside drive range, past no Tide-lost star), scanning on arrival. */
function flyToward(survey, target) {
  const stars = survey.sector.stars;
  const range = stats(survey).jumpRange;
  const prev = new Map([[survey.starId, null]]);
  const queue = [survey.starId];
  while (queue.length && !prev.has(target.id)) {
    const at = stars[queue.shift()];
    for (const s of stars) {
      if (prev.has(s.id) || s.lost || (s.special && s !== target)) continue;
      if (Math.hypot(s.x - at.x, s.y - at.y) > range) continue;
      prev.set(s.id, at.id);
      queue.push(s.id);
    }
  }
  if (!prev.has(target.id)) return false;
  const path = [];
  for (let id = target.id; id !== survey.starId; id = prev.get(id)) path.unshift(stars[id]);
  for (const star of path) {
    survey.fuel = stats(survey).fuelMax;
    performJump(survey, star);
    for (const p of star.planets) completeScan(survey, p);
  }
  return true;
}

/** Recovers the first Echo Core with the same site rules the rover uses. */
function recoverCore(survey, index) {
  const core = survey.sector.cores[index];
  const star = survey.sector.stars[core.starId];
  const planet = star.planets.find((p) => p.id === core.planetId);
  completeScan(survey, planet);
  const keep = survey.starId;
  survey.starId = star.id;
  collectSite(survey, planet, { id: 'core-0', kind: 'core', amount: 0 });
  if (planet.features.includes('ruins')) collectSite(survey, planet, { id: 'ruins-0', kind: 'ruins', amount: 0 });
  survey.starId = keep;
}

/** Lands on the first few surveyed worlds and takes their sample, probe and ruin sites. */
function harvestSites(survey, worlds) {
  const keep = survey.starId;
  for (const id of survey.codexPlanets.slice(0, worlds)) {
    const [sid, idx] = id.split('-').map(Number);
    const planet = survey.sector.stars[sid].planets[idx];
    if (!planet.landable) continue;
    survey.starId = sid;
    for (const f of planet.features) {
      const site = FEATURES[f].site;
      if (site && site !== 'core') collectSite(survey, planet, { id: `${site}-0`, kind: site, amount: 44 });
    }
  }
  survey.starId = keep;
}

function midRunSurvey(seed) {
  const survey = createSurvey(seed);
  playForward(survey, 4);
  harvestSites(survey, 6);
  recoverCore(survey, 0);
  buyUpgrade(survey, 'scanner');
  survey.fuel = Math.round(stats(survey).fuelMax * 0.62);
  survey.hull = 84;
  return survey;
}

/** Locates the next unfound Echo Core as a rumour or an inscription would: its star goes on the chart with its mark. */
function pinpointNextCore(survey) {
  // A core at the star the Moth is at would hide its marker; a rumour points somewhere else.
  const core = survey.sector.cores.find((c) => !c.found && c.starId !== survey.starId) ?? survey.sector.cores.find((c) => !c.found);
  if (!core) return;
  core.pinpointed = true;
  const cs = survey.sector.stars[core.starId];
  if (cs.known < 1) cs.known = 1;
}

/** A visited system with a ringed giant and several worlds, for the flight scene. */
function scenicStar(survey) {
  const visited = survey.sector.stars.filter((s) => s.visited && !s.special);
  const score = (s) => s.planets.length + (s.planets.some((p) => p.rings) ? 3 : 0) + (s.planets.some((p) => !p.scanned && p.kind !== 'gas') ? 2 : 0);
  return visited.sort((a, b) => score(b) - score(a))[0] ?? currentStar(survey);
}

export function stageScreenshot(game, shot, seed) {
  const input = game.input;
  if (shot === 'title') {
    game.setMode('title', { seed });
    return;
  }
  game.survey = midRunSurvey(seed);
  const survey = game.survey;

  if (shot === 'flight') {
    const star = scenicStar(survey);
    survey.starId = star.id;
    const target = star.planets.find((p) => p.kind !== 'gas') ?? star.planets[0];
    target.scanned = false;
    survey.codexPlanets = survey.codexPlanets.filter((id) => id !== target.id);
    // A world not yet scanned still holds its Echo Core: the core aboard is another one, and this
    // system's core stays where the ruins located it, the next step the HUD names.
    const held = survey.sector.cores.find((c) => c.found && c.planetId === target.id);
    if (held) {
      held.found = false;
      survey.coresHeld = survey.coresHeld.filter((i) => i !== held.index);
      target.sitesTaken = target.sitesTaken.filter((id) => !id.startsWith('core-'));
      const other = survey.sector.cores.find((c) => !c.found && c !== held);
      if (other) recoverCore(survey, other.index);
    }
    // The log keeps no line about the world being scanned, so it and the prompt agree it is new.
    survey.log = survey.log.filter((e) => !e.text.includes(target.name));
    const giant = star.planets.find((p) => p !== target && p.rings) ?? star.planets.find((p) => p !== target && p.kind === 'gas');
    // Swing the giant close to the target so one frame holds both.
    if (giant) giant.angle = target.angle + (giant.orbit > target.orbit ? 0.3 : -0.3);
    game.setMode('flight', { arrival: 'shot', zoom: 0.78 });
    const mode = game.mode;
    const tx = Math.cos(target.angle) * target.orbit, ty = Math.sin(target.angle) * target.orbit;
    const out = target.angle + 0.5;
    // The framed spot: where the Moth is by the time the scan has run most of its course.
    const fx = tx + Math.cos(out) * (target.radius + 230);
    const fy = ty + Math.sin(out) * (target.radius + 230);
    // Closing on the world at an angle: the drift path curves past its limb, not into it.
    mode.ship.angle = Math.atan2(ty - fy, tx - fx) + 0.8;
    // It comes in nose first under thrust, starting a little short of that spot and to its side,
    // so the camera (which leads along the velocity) settles on the same frame as the scan runs.
    const [hx, hy] = [Math.cos(mode.ship.angle), Math.sin(mode.ship.angle)];
    mode.ship.x = fx - hx * SHIP_LEAD[0] - hy * SHIP_LEAD[1];
    mode.ship.y = fy - hy * SHIP_LEAD[0] + hx * SHIP_LEAD[1];
    mode.ship.vx = Math.cos(mode.ship.angle) * 45;
    mode.ship.vy = Math.sin(mode.ship.angle) * 45;
    mode.camera.x = (fx + tx) / 2;
    mode.camera.y = (fy + ty) / 2;
    if (giant) {
      // Turn the giant along its orbit to the open right-hand side of the frame.
      const z = mode.camera.zoom;
      const want = [mode.camera.x + (game.w * 0.7 - game.w / 2) / z, mode.camera.y + (game.h * 0.45 - game.h / 2) / z];
      giant.angle = Math.atan2(want[1], want[0]);
    }
    // Turn every other world along its orbit to the nearest spot that is in open frame: clear of the
    // panels, the survey banner, the target and the giant. The camera eases from the staged midpoint
    // toward the ship while the scan runs, so a spot must be clear for both.
    const z = mode.camera.zoom;
    // Third: about where the camera is when the shot is taken, leading the Moth along its burn.
    const cams = [[mode.camera.x, mode.camera.y], [fx, fy], [fx + hx * 85 + hy * 42, fy + hy * 85 - hx * 42]];
    const screenAt = (p, a, [cx, cy]) => [(Math.cos(a) * p.orbit - cx) * z + game.w / 2, (Math.sin(a) * p.orbit - cy) * z + game.h / 2];
    const taken = [target, giant].filter(Boolean).map((p) => [p, screenAt(p, p.angle, cams[1])]);
    const clear = (p, a, margin, bottom) => cams.every((cam) => {
      const [sx, sy] = screenAt(p, a, cam);
      if (sx < 380 || sx > game.w - 240 || sy < 120 || sy > game.h - bottom) return false;
      return taken.every(([q, [qx, qy]]) => Math.hypot(sx - qx, sy - qy) > (q.radius + p.radius) * z + margin);
    });
    const nearestClear = (p, margin, bottom) => {
      for (let k = 0; k < 80; k++) {
        const a = p.angle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.08;
        if (clear(p, a, margin, bottom)) return a;
      }
      return null;
    };
    for (const p of star.planets) {
      if (p === target || p === giant) continue;
      // Roomy spot first, then a tighter one; a world with neither is left where its orbit has it.
      p.angle = nearestClear(p, 120, 250) ?? nearestClear(p, 30, 200) ?? p.angle;
      taken.push([p, screenAt(p, p.angle, cams[1])]);
    }
    // A comet rounding the star in the open sky between the star and the scanned world.
    const [cx, cy] = [(cams[0][0] + cams[1][0]) / 2, (cams[0][1] + cams[1][1]) / 2];
    cometAtPerihelion(star, cx + (COMET_AT[0] - game.w / 2) / z, cy + (COMET_AT[1] - game.h / 2) / z, 1.1);
    const scanned = star.planets.find((p) => p !== target && p.scanned);
    if (scanned) {
      // The banner's survey is the newest line in the log, as it is when a scan completes in play.
      const entry = survey.log.find((e) => e.text.startsWith(`Surveyed ${scanned.name}:`));
      mode.toast = { title: `WORLD SURVEYED: ${scanned.name.toUpperCase()}`, text: [PLANET_KINDS[scanned.kind].label, ...scanned.features.map((f) => FEATURES[f].label)].join(' · '), color: '#6ff7d8', t: 0.6, life: 60, planet: scanned, reward: entry ? `+${entry.value} ⟡` : null };
      if (entry) {
        survey.log = [entry, ...survey.log.filter((e) => e !== entry)];
        entry.day = survey.day;
      }
    }
    // Behind it, the wake of the coast that brought it here, with every world now in place.
    mode.coastWakeBehind();
    input.simulate('e', true);
    input.simulate('w', true);
    return;
  }

  if (shot === 'chart') {
    // Later in the same run: five more jumps east, so the Tide has swallowed the first stars of the route.
    playForward(survey, 5);
    survey.fuel = Math.round(stats(survey).fuelMax * 0.58);
    game.setMode('chart', {});
    const here = currentStar(survey);
    const reach = survey.sector.stars.filter((s) => !s.visited && jumpBlocker(survey, s) === null).sort((a, b) => b.x - a.x);
    pinpointNextCore(survey);
    // The planner shows the first jump of the plotted course to the located core, as F picks it in play.
    const core = survey.sector.cores.find((c) => c.pinpointed && !c.found);
    const plotted = core && plotCourse(survey, survey.sector.stars[core.starId]);
    game.mode.selected = plotted?.hops[0] ?? reach[0] ?? here;
    return;
  }

  if (shot === 'surface') {
    const core = survey.sector.cores[1];
    const star = survey.sector.stars[core.starId];
    const planet = star.planets.find((p) => p.id === core.planetId);
    survey.starId = star.id;
    star.visited = true;
    completeScan(survey, planet);
    game.setMode('surface', { planet, o2: stats(survey).o2Max * 0.58 });
    const mode = game.mode;
    const site = mode.sites.find((s) => s.kind === 'core') ?? mode.sites[0];
    // The rover waits inside survey reach, below and left of the core with its nose on it:
    // core, label and headlight all read, and the light stays clear of the title.
    const park = [-50, 34];
    const end = { x: site.x + park[0], y: site.y + park[1] };
    const heading = Math.atan2(-park[1], -park[0]);
    // Drive the rover's path from the lander to where it parked, so the fog and the wheel ruts show
    // where it went: a curve that leaves the lander and arrives along the rover's heading, picked
    // among a few bends for the least lava crossed and the gentlest turning.
    const curve = (bend, reach, f) => {
      const p1 = { x: mode.lander.x + Math.cos(bend) * reach, y: mode.lander.y + Math.sin(bend) * reach };
      const p2 = { x: end.x - Math.cos(heading) * reach, y: end.y - Math.sin(heading) * reach };
      const g = 1 - f;
      return {
        x: g * g * g * mode.lander.x + 3 * g * g * f * p1.x + 3 * g * f * f * p2.x + f * f * f * end.x,
        y: g * g * g * mode.lander.y + 3 * g * g * f * p1.y + 3 * g * f * f * p2.y + f * f * f * end.y,
      };
    };
    const steps = 80;
    let best = null;
    for (let k = 0; k < 16; k++) {
      for (const reach of [300, 450, 600]) {
        const bend = (k / 16) * Math.PI * 2;
        let wet = 0, turn = 0, last = null, prev = curve(bend, reach, 0);
        for (let i = 1; i <= steps; i++) {
          const p = curve(bend, reach, i / steps);
          if (mode.isHazard(p.x, p.y)) wet++;
          const a = Math.atan2(p.y - prev.y, p.x - prev.x);
          if (last !== null) turn += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
          last = a;
          prev = p;
        }
        const cost = wet + turn * 6;
        if (!best || cost < best.cost) best = { cost, bend, reach };
      }
    }
    let prev = curve(best.bend, best.reach, 0);
    for (let i = 1; i <= steps; i++) {
      const p = curve(best.bend, best.reach, i / steps);
      mode.revealFog(p.x, p.y, 230);
      mode.tracks.push([p.x, p.y, Math.atan2(p.y - prev.y, p.x - prev.x)]);
      prev = p;
    }
    mode.rover.x = end.x;
    mode.rover.y = end.y;
    mode.rover.angle = heading;
    // The camera starts on the rover, as it follows it in play.
    mode.camera.x = mode.rover.x;
    mode.camera.y = mode.rover.y;
    mode.toast = null;
    input.simulate('e', true);
    return;
  }

  if (shot === 'codex') {
    pinpointNextCore(survey);
    game.setMode('codex', {});
    return;
  }

  if (shot === 'outpost') {
    const station = survey.sector.stars.find((s) => s.visited && s.station);
    survey.starId = station.id;
    game.setMode('outpost', { station: station.station });
    return;
  }

  if (shot === 'ending') {
    // The rest of the run flown for real: hop to each open core's star, recover it, then on to the Gate.
    const { sector } = survey;
    for (const core of sector.cores) {
      if (core.found && survey.route.includes(core.starId)) continue;
      flyToward(survey, sector.stars[core.starId]);
      recoverCore(survey, sector.cores.indexOf(core));
    }
    flyToward(survey, sector.stars[sector.gateId]);
    if (!survey.ending) declareVictory(survey);
    game.setMode('ending');
    return;
  }
  game.setMode('title', { seed });
}
