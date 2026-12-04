// What orbits each star: planets with their kinds, palettes, features and surface sites,
// plus belts, wrecks and outposts that make a system worth the detour.

import { createRng, hashSeed } from '../core/random.js';
import { makePlanetName, makeDerelictName } from './names.js';

/** Planet kinds. Palettes are [low, mid, high] RGB used by the planet painter and the surface terrain. */
export const PLANET_KINDS = {
  rocky: { label: 'Barren rock', landable: true, value: 24, palette: [[58, 52, 50], [112, 100, 92], [176, 164, 150]], atmo: null },
  desert: { label: 'Dune world', landable: true, value: 30, palette: [[120, 70, 38], [196, 132, 70], [238, 200, 140]], atmo: [255, 190, 120] },
  ice: { label: 'Ice shelf world', landable: true, value: 34, palette: [[70, 104, 140], [160, 200, 228], [236, 246, 255]], atmo: [170, 220, 255] },
  lava: { label: 'Molten world', landable: true, value: 46, palette: [[28, 18, 20], [90, 36, 28], [255, 120, 40]], atmo: [255, 110, 50] },
  ocean: { label: 'Archipelago world', landable: true, value: 52, palette: [[16, 48, 98], [32, 110, 150], [196, 210, 160]], atmo: [120, 190, 255] },
  verdant: { label: 'Lantern-moss world', landable: true, value: 70, palette: [[20, 52, 60], [46, 140, 120], [200, 240, 170]], atmo: [140, 255, 210] },
  toxic: { label: 'Caustic haze world', landable: true, value: 40, palette: [[70, 74, 20], [160, 170, 50], [230, 236, 150]], atmo: [210, 230, 90] },
  gas: { label: 'Gas giant', landable: false, value: 28, palette: [[120, 76, 60], [210, 160, 110], [250, 228, 190]], atmo: [255, 210, 170] },
};

/**
 * Survey features a scan can reveal; `site` names the surface site a feature puts on the ground,
 * `short` is the word the discovery log uses.
 */
export const FEATURES = {
  minerals: { label: 'Rich mineral veins', short: 'ore', value: 18, site: 'minerals' },
  volatiles: { label: 'Volatile ice (fuel)', short: 'fuel ice', value: 10, site: 'fuel' },
  ruins: { label: 'Choir ruins', short: 'ruins', value: 40, site: 'ruins' },
  probe: { label: 'Crashed survey probe', short: 'probe', value: 20, site: 'probe' },
  life: { label: 'Living lantern-moss', short: 'life', value: 45, site: 'life' },
  storms: { label: 'Surface storms (O2 drain)', short: 'storms', value: 8, site: null },
  vents: { label: 'Magma vents (hull hazard)', short: 'vents', value: 8, site: null },
  deuterium: { label: 'Deuterium-rich upper air', short: 'deuterium', value: 12, site: null },
  core: { label: 'Choir resonance: overwhelming', short: 'ECHO CORE', value: 120, site: 'core' },
};

const FEATURE_POOLS = {
  rocky: [['minerals', 5], ['probe', 2], ['ruins', 1.4], ['volatiles', 1]],
  desert: [['minerals', 3], ['ruins', 2.2], ['probe', 2], ['storms', 2]],
  ice: [['volatiles', 5], ['minerals', 2], ['probe', 1.5], ['ruins', 1.2]],
  lava: [['minerals', 4], ['vents', 4], ['ruins', 1]],
  ocean: [['life', 3], ['volatiles', 2], ['ruins', 1.6], ['storms', 1]],
  verdant: [['life', 5], ['ruins', 2], ['minerals', 1]],
  toxic: [['minerals', 3], ['storms', 3], ['probe', 2], ['ruins', 1]],
  gas: [['deuterium', 4]],
};

function pickKind(rng, orbitIndex, starClass) {
  const hot = orbitIndex === 0 || starClass === 'blue';
  return rng.weighted([
    ['rocky', 4], ['desert', hot ? 4 : 2], ['ice', hot ? 0.5 : 3], ['lava', hot ? 4 : 1],
    ['ocean', 1.6], ['verdant', 1.3], ['toxic', 2], ['gas', orbitIndex >= 2 ? 5 : 0.6],
  ]);
}

/** Dune and rock worlds carry one landmark trait seen from orbit, so worlds of a kind are not twins. */
const DRY_TRAITS = ['caps', 'basalt', 'canyons'];

function makePlanet(rng, star, index, orbit) {
  const kind = pickKind(rng, index, star.cls);
  const seed = hashSeed(star.seed, index, 77);
  const def = PLANET_KINDS[kind];
  const radius = kind === 'gas' ? rng.range(120, 175) : rng.range(42, 78);
  const featureCount = kind === 'gas' ? 1 : rng.int(1, 3);
  const features = [];
  for (let i = 0; i < featureCount; i++) {
    const f = rng.weighted(FEATURE_POOLS[kind]);
    if (!features.includes(f)) features.push(f);
  }
  return {
    id: `${star.id}-${index}`,
    starId: star.id,
    index,
    kind,
    name: makePlanetName(rng, star.name, index, kind),
    radius,
    orbit,
    angle: rng.range(0, Math.PI * 2),
    // Slow enough to dock with, fast enough that the system visibly turns.
    angularSpeed: (rng.chance(0.85) ? 1 : -1) * 9 / Math.pow(orbit, 1.15),
    rings: kind === 'gas' ? rng.chance(0.55) : rng.chance(0.08),
    tilt: rng.range(-0.5, 0.5),
    hue: rng.range(-18, 18),
    seed,
    trait: kind === 'desert' || kind === 'rocky' ? DRY_TRAITS[(seed >>> 5) % 3] : null,
    features,
    landable: def.landable,
    skimReserve: kind === 'gas' ? rng.range(60, 110) : 0,
    scanned: false,
    landed: false,
    sitesTaken: [],
  };
}

/** Fills a star with planets, belts, wrecks and an outpost, deterministically from its seed. */
export function populateSystem(star) {
  const rng = createRng(hashSeed(star.seed, 404));
  const count = star.special === 'gate' ? 0 : rng.int(2, 5);
  star.planets = [];
  let orbit = rng.range(360, 460);
  for (let i = 0; i < count; i++) {
    star.planets.push(makePlanet(rng, star, i, orbit));
    orbit += rng.range(260, 360);
  }
  star.systemRadius = Math.max(orbit + 200, 1500);
  star.wellRadius = Math.min(orbit - 120, 1150);
  star.belt = rng.chance(0.4) && count >= 2
    ? { radius: (star.planets[0].orbit + star.planets[1].orbit) / 2, width: 70, count: rng.int(40, 70) }
    : null;
  star.derelict = rng.chance(0.35)
    ? { name: makeDerelictName(rng), orbit: rng.range(500, orbit - 100), angle: rng.range(0, 6.28), scanned: false }
    : null;
  if (star.outpost) {
    star.station = { name: `${star.name} Lamp Station`, orbit: rng.range(520, 760), angle: rng.range(0, 6.28) };
  }
}

/** Places an Echo Core on the best landable world of a star (ruins first). */
export function plantEchoCore(star, coreIndex) {
  const landable = star.planets.filter((p) => p.landable);
  if (landable.length === 0) {
    const rng = createRng(hashSeed(star.seed, 9));
    const p = makePlanet(rng, star, star.planets.length, star.planets.length ? star.planets.at(-1).orbit + 300 : 520);
    p.kind = 'desert';
    p.landable = true;
    p.radius = 60;
    p.name = `${star.name} ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][p.index] ?? p.index + 1}`;
    star.planets.push(p);
    star.systemRadius = Math.max(star.systemRadius, p.orbit + 260);
    landable.push(p);
  }
  const target = landable.find((p) => p.features.includes('ruins')) ?? landable[0];
  target.features = ['core', ...target.features.filter((f) => f !== 'core')];
  target.coreIndex = coreIndex;
  return target;
}

/** How much more a star's scans pay than those at the Tide's edge: deeper into the Reach pays more. */
export function depthPay(star) {
  return 1 + star.x / 1600;
}

/** Survey value of a planet's first scan, rising with the distance from the Tide's edge. */
export function scanValue(planet, star) {
  const base = PLANET_KINDS[planet.kind].value;
  const extra = planet.features.reduce((s, f) => s + FEATURES[f].value, 0);
  return Math.round((base + extra * 0.6) * depthPay(star));
}
