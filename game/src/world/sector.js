// The Lantern Reach: one procedurally charted sector of stars between the Pale Tide (west)
// and the Choir Gate (east), with outposts, dust murk and four hidden Echo Cores.

import { createRng, hashSeed, dist } from '../core/random.js';
import { makeStarName, makeWord } from './names.js';
import { populateSystem, plantEchoCore } from './planets.js';

export const SECTOR_W = 3000;
export const SECTOR_H = 1800;
export const CORE_COUNT = 4;

export const STAR_CLASSES = {
  red: { label: 'Red dwarf', color: [255, 122, 92], radius: 70, mass: 0.7 },
  orange: { label: 'Orange star', color: [255, 178, 106], radius: 85, mass: 0.85 },
  yellow: { label: 'Yellow star', color: [255, 233, 168], radius: 95, mass: 1 },
  white: { label: 'White star', color: [240, 244, 255], radius: 100, mass: 1.15 },
  blue: { label: 'Blue giant (flares)', color: [150, 196, 255], radius: 130, mass: 1.5 },
  violet: { label: 'Lantern pulsar (flares)', color: [200, 160, 255], radius: 55, mass: 1.3 },
  gate: { label: 'The Choir Gate', color: [180, 255, 236], radius: 80, mass: 0.6 },
};

/** Where the Pale Tide's front stands (chart x) on a given day. */
export function tideFrontX(day) {
  // Slow at first, then gaining: tools/route-sim.mjs keeps a searching pilot (3.5 days a system) mostly ahead.
  return -260 + 24 * day + 0.05 * day * day;
}

function placeStars(rng) {
  const stars = [];
  const add = (x, y, extra = {}) => {
    const star = { id: stars.length, x, y, ...extra };
    stars.push(star);
    return star;
  };
  add(250, SECTOR_H / 2 + rng.range(-120, 120), { special: 'start' });
  add(SECTOR_W - 140, SECTOR_H / 2 + rng.range(-160, 160), { special: 'gate' });
  let attempts = 0;
  while (stars.length < 56 && attempts < 6000) {
    attempts++;
    const x = rng.range(120, SECTOR_W - 160);
    const y = rng.range(110, SECTOR_H - 110);
    if (stars.every((s) => dist(s.x, s.y, x, y) > 175)) add(x, y);
  }
  return stars;
}

function placeMurk(rng) {
  const clouds = [];
  for (let i = 0; i < 5; i++) {
    clouds.push({
      x: rng.range(700, SECTOR_W - 500),
      y: rng.range(250, SECTOR_H - 250),
      rx: rng.range(220, 380),
      ry: rng.range(140, 260),
      rot: rng.range(0, Math.PI),
    });
  }
  return clouds;
}

/** True when a chart point lies inside a dust murk cloud (jumps there cost more fuel). */
export function inMurk(sector, x, y) {
  return sector.murk.some((c) => {
    const dx = x - c.x, dy = y - c.y;
    const cos = Math.cos(-c.rot), sin = Math.sin(-c.rot);
    const u = (dx * cos - dy * sin) / c.rx, v = (dx * sin + dy * cos) / c.ry;
    return u * u + v * v < 1;
  });
}

/** Generates the whole sector for a survey seed. */
export function generateSector(seed) {
  const rng = createRng(hashSeed(seed, 1));
  const stars = placeStars(rng);
  for (const star of stars) {
    star.seed = hashSeed(seed, star.id, 31);
    star.name = star.special === 'gate' ? 'The Choir Gate' : makeStarName(rng);
    star.cls = star.special === 'gate' ? 'gate'
      : star.special === 'start' ? 'yellow'
      : rng.weighted([['red', 5], ['orange', 4], ['yellow', 3], ['white', 2], ['blue', 1.2], ['violet', 0.8]]);
    star.known = 0;
    star.visited = false;
    star.outpost = star.special === 'start';
  }

  // Outposts: one in every 420-wide band east of the start, so refuelling is a route choice, not a lottery.
  for (let bx = 600; bx < SECTOR_W - 300; bx += 420) {
    const band = stars.filter((s) => !s.special && s.x >= bx && s.x < bx + 420);
    if (band.length) rng.pick(band).outpost = true;
  }
  for (const star of stars) populateSystem(star);

  // Echo Cores: one in each eastward band, never at an outpost.
  const bands = [[700, 1250], [1150, 1750], [1650, 2250], [2150, 2650]];
  const cores = [];
  bands.forEach(([lo, hi], i) => {
    const pool = stars.filter((s) => !s.special && !s.outpost && s.x >= lo && s.x < hi && s.coreIndex === undefined);
    const star = rng.pick(pool);
    star.coreIndex = i;
    const planet = plantEchoCore(star, i);
    cores.push({ index: i, starId: star.id, planetId: planet.id, found: false, pinpointed: false });
  });

  const sector = {
    seed,
    name: `${makeWord(rng, 2)} Reach`,
    stars,
    murk: placeMurk(rng),
    cores,
    startId: 0,
    gateId: 1,
  };
  return sector;
}

/** Fuel a jump costs between two stars for a ship with a given drive efficiency. */
export function jumpFuelCost(sector, from, to, efficiency) {
  const d = dist(from.x, from.y, to.x, to.y);
  const murk = inMurk(sector, to.x, to.y) ? 1.35 : 1;
  return Math.ceil(d * 0.085 * efficiency * murk);
}

/** Days a jump takes (the Tide keeps moving while the drive spools). */
export function jumpDays(from, to) {
  return Math.max(1, Math.round(dist(from.x, from.y, to.x, to.y) / 110));
}

/** Marks stars within the long-range sensor radius of a point as sensed. */
export function senseAround(sector, x, y, radius) {
  let newly = 0;
  for (const s of sector.stars) {
    if (s.known < 1 && dist(s.x, s.y, x, y) <= radius) {
      s.known = 1;
      newly++;
    }
  }
  return newly;
}
