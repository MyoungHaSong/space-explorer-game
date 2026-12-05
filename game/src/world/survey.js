// The survey run: the skiff Moth's stores and upgrades, the calendar the Tide keeps,
// the discovery log, and every rule that turns a discovery into a next move.

import { generateSector, tideFrontX, jumpFuelCost, jumpDays, senseAround, CORE_COUNT } from './sector.js';
import { scanValue, FEATURES, PLANET_KINDS } from './planets.js';
import { dist } from '../core/random.js';
import { CHOIR_FRAGMENTS } from './lore.js';

export const UPGRADES = {
  drive: { label: 'Drive coil', effect: '+110 jump range, 6% less fuel a jump', costs: [150, 290, 460] },
  tank: { label: 'Fuel bladder', effect: '+35 fuel capacity', costs: [110, 230, 380] },
  scanner: { label: 'Deep scanner', effect: 'faster scans, +140 sensor sweep', costs: [130, 260, 420] },
  hull: { label: 'Hull lattice', effect: '+30 hull, resists flares', costs: [100, 210, 360] },
  rover: { label: 'Rover O2 tanks', effect: '+25 s of air on the surface', costs: [80, 170, 290] },
  scoop: { label: 'Fuel scoop', effect: 'skim gas giants twice as fast', costs: [90, 210] },
};

export function createSurvey(seed) {
  const sector = generateSector(seed);
  const start = sector.stars[sector.startId];
  const survey = {
    seed,
    sector,
    day: 0,
    starId: start.id,
    fuel: 100,
    hull: 100,
    credits: 120,
    upgrades: { drive: 0, tank: 0, scanner: 0, hull: 0, rover: 0, scoop: 0 },
    coresHeld: [],
    log: [],
    codexPlanets: [],
    fragments: [],
    hints: [],
    route: [start.id],
    stats: { jumps: 0, scans: 0, landings: 0, samples: 0, distance: 0 },
    ending: null,
  };
  start.visited = true;
  start.known = 2;
  senseAround(sector, start.x, start.y, stats(survey).senseRadius);
  addLog(survey, 'launch', `Moth launched from ${start.name}. The Pale Tide is rising in the west.`);
  return survey;
}

/** Ship numbers derived from the installed upgrades. */
export function stats(survey) {
  const u = survey.upgrades;
  return {
    jumpRange: 360 + 110 * u.drive,
    efficiency: 1 - 0.06 * u.drive,
    fuelMax: 100 + 35 * u.tank,
    hullMax: 100 + 30 * u.hull,
    scanRange: 400 + 90 * u.scanner,
    scanTime: 1.8 - 0.3 * u.scanner,
    senseRadius: 430 + 140 * u.scanner,
    o2Max: 55 + 25 * u.rover,
    scoopRate: 7 * (1 + u.scoop),
    flareResist: 1 / (1 + 0.6 * u.hull),
  };
}

export function currentStar(survey) {
  return survey.sector.stars[survey.starId];
}

export function addLog(survey, kind, text, value = 0) {
  survey.log.unshift({ day: survey.day, kind, text, value, age: 0 });
  if (survey.log.length > 60) survey.log.length = 60;
}

/** Advances the calendar; stars the Tide passes are lost. */
export function passDays(survey, days) {
  survey.day += days;
  const front = tideFrontX(survey.day);
  for (const s of survey.sector.stars) {
    if (!s.lost && s.x < front) s.lost = true;
  }
}

export function tideDistance(survey) {
  return currentStar(survey).x - tideFrontX(survey.day);
}

/**
 * The survey's next step in one line, for the HUD: where the latest discoveries point.
 * `landedOn` is the world the rover is on, if any. Returns { text, urgent }.
 */
export function nextObjective(survey, landedOn = null) {
  const here = currentStar(survey);
  const { sector } = survey;
  const gap = tideDistance(survey);
  if (gap < 250) return { text: `The Tide is ${Math.round(gap)} ly behind: jump east`, urgent: true };
  if (survey.coresHeld.length >= CORE_COUNT) {
    const gate = sector.stars[sector.gateId];
    if (here.id === gate.id) return { text: "Fly into the Gate's eye to sound the four cores", urgent: false };
    return { text: `All 4 cores aboard: sound the Choir Gate, ${Math.round(gate.x - here.x)} ly east`, urgent: false };
  }
  const open = (p) => p.scanned && p.features.includes('core') && !sector.cores[p.coreIndex].found;
  if (landedOn && open(landedOn)) return { text: 'Drive to the Echo Core and survey its cradle', urgent: false };
  const local = here.planets.find(open);
  if (local) return { text: `Echo Core on ${local.name}: land and recover it`, urgent: false };
  const marked = sector.cores.filter((c) => c.pinpointed && !c.found).map((c) => sector.stars[c.starId])
    .sort((a, b) => dist(here.x, here.y, a.x, a.y) - dist(here.x, here.y, b.x, b.y));
  if (marked.length) {
    const cs = marked[0];
    if (cs.id === here.id) return { text: 'An Echo Core lies in this system: scan its worlds', urgent: false };
    const far = dist(here.x, here.y, cs.x, cs.y);
    const hops = far > stats(survey).jumpRange ? plotCourse(survey, cs)?.hops.length : 1;
    const how = hops === 1 ? 'in drive range: jump there from the chart' : hops ? `${hops} jumps: press F on the chart to follow the plotted course` : 'no chain of stars reaches it yet: sense more of the Reach';
    return { text: `Echo Core at ${cs.name}, ${Math.round(far)} ly away (${how})`, urgent: false };
  }
  // Unread ruins close by are the quickest way to the next core.
  const unread = (p) => p.scanned && p.landable && p.features.includes('ruins') && !p.sitesTaken.some((id) => id.startsWith('ruins'));
  if (landedOn && unread(landedOn)) return { text: 'Read the Choir ruins here: they point to the next core', urgent: false };
  const ruins = here.planets.find(unread);
  if (ruins && !landedOn) return { text: `Choir ruins on ${ruins.name}: land and read them to locate a core`, urgent: false };
  return { text: 'Find Choir ruins or buy a rumour to locate a core', urgent: false };
}

/** Why a jump is impossible, or null when the Moth can make it. */
export function jumpBlocker(survey, target) {
  const here = currentStar(survey);
  const st = stats(survey);
  if (target.id === here.id) return 'You are here';
  if (target.lost) return 'Swallowed by the Tide';
  if (dist(here.x, here.y, target.x, target.y) > st.jumpRange) return 'Beyond drive range';
  if (jumpFuelCost(survey.sector, here, target, st.efficiency) > survey.fuel) return 'Not enough fuel';
  return null;
}

export function jumpPreview(survey, target) {
  const here = currentStar(survey);
  return {
    fuel: jumpFuelCost(survey.sector, here, target, stats(survey).efficiency),
    days: jumpDays(here, target),
    distance: Math.round(dist(here.x, here.y, target.x, target.y)),
  };
}

/**
 * The cheapest chain of jumps from the Moth's star to a target, weighing fuel, days (a day is
 * worth 8 fuel: every day lets the Tide gain) and each stop (12: fewer, longer jumps), each hop inside drive
 * range and none through a star the Tide has taken. Returns { hops, fuel, days, refuel } or null;
 * `refuel` is true when a Lamp Station lies on the way, since a long chain only works with one.
 */
export function plotCourse(survey, target) {
  const { stars } = survey.sector;
  const here = currentStar(survey);
  const st = stats(survey);
  const DAY_WEIGHT = 8, HOP_WEIGHT = 12;
  const cost = new Map([[here.id, 0]]);
  const prev = new Map();
  const open = new Set([here.id]);
  while (open.size) {
    let at = null;
    for (const id of open) if (at === null || cost.get(id) < cost.get(at)) at = id;
    open.delete(at);
    if (at === target.id) break;
    const a = stars[at];
    for (const b of stars) {
      if (b.lost || (b.special && b !== target) || b.id === at) continue;
      if (dist(a.x, a.y, b.x, b.y) > st.jumpRange) continue;
      const c = cost.get(at) + jumpFuelCost(survey.sector, a, b, st.efficiency) + jumpDays(a, b) * DAY_WEIGHT + HOP_WEIGHT;
      if (c < (cost.get(b.id) ?? Infinity)) {
        cost.set(b.id, c);
        prev.set(b.id, at);
        open.add(b.id);
      }
    }
  }
  if (!cost.has(target.id)) return null;
  const hops = [];
  for (let id = target.id; id !== here.id; id = prev.get(id)) hops.unshift(stars[id]);
  let days = 0, fuel = 0;
  hops.reduce((from, to) => {
    days += jumpDays(from, to);
    fuel += jumpFuelCost(survey.sector, from, to, st.efficiency);
    return to;
  }, here);
  return { hops, fuel, days, refuel: hops.some((s) => s.outpost) };
}

/** Commits a jump: pays fuel and days, charts the arrival, and senses the stars around it. */
export function performJump(survey, target) {
  const here = currentStar(survey);
  const cost = jumpPreview(survey, target);
  survey.fuel -= cost.fuel;
  passDays(survey, cost.days);
  survey.stats.jumps++;
  survey.stats.distance += cost.distance;
  survey.starId = target.id;
  survey.route.push(target.id);
  const firstVisit = !target.visited;
  target.visited = true;
  target.known = 2;
  const sensed = senseAround(survey.sector, target.x, target.y, stats(survey).senseRadius);
  if (firstVisit) {
    const bonus = Math.round(8 + target.x / 90);
    survey.credits += bonus;
    addLog(survey, 'jump', `Charted ${target.name} (${cost.days} d, ${cost.fuel} fuel)${sensed ? `, ${sensed} new stars sensed` : ''}`, bonus);
  } else {
    addLog(survey, 'jump', `Returned to ${target.name} (${cost.days} d, ${cost.fuel} fuel)`);
  }
  if (here.special === 'start' && survey.stats.jumps === 1) {
    addLog(survey, 'hint', 'Scan worlds: Choir resonance points toward the Echo Cores.');
  }
  checkEndings(survey);
}

/** The nearest Echo Core not yet recovered, from a chart point. */
function nearestOpenCore(survey, x, y) {
  let best = null, bestD = Infinity;
  for (const core of survey.sector.cores) {
    if (core.found) continue;
    const s = survey.sector.stars[core.starId];
    const d = dist(x, y, s.x, s.y);
    if (d < bestD) { bestD = d; best = core; }
  }
  return best;
}

/** First scan of a planet: pays its survey value, files it in the codex and reads the resonance. */
export function completeScan(survey, planet) {
  if (planet.scanned) return null;
  const star = currentStar(survey);
  planet.scanned = true;
  const value = scanValue(planet, star);
  survey.credits += value;
  survey.stats.scans++;
  survey.codexPlanets.push(planet.id);
  const tags = planet.features.map((f) => FEATURES[f].short).join(', ');
  addLog(survey, planet.features.includes('core') ? 'core' : 'scan', `Surveyed ${planet.name}: ${PLANET_KINDS[planet.kind].label.toLowerCase()}${tags ? ` · ${tags}` : ''}`, value);
  const core = nearestOpenCore(survey, star.x, star.y);
  if (core && !planet.features.includes('core')) {
    const cs = survey.sector.stars[core.starId];
    const d = dist(star.x, star.y, cs.x, cs.y);
    if (!survey.hints.some((h) => h.fromId === star.id && h.coreIndex === core.index)) {
      survey.hints.push({ fromId: star.id, coreIndex: core.index, angle: Math.atan2(cs.y - star.y, cs.x - star.x), spread: Math.min(0.55, 90 / Math.max(d, 1) + 0.12), length: d * 1.25 });
      addLog(survey, 'hint', `Choir resonance bearing ${bearingWord(cs.x - star.x, cs.y - star.y)}, ~${Math.round(d / 10) * 10} ly`);
    }
  }
  if (planet.features.includes('core')) {
    const c = survey.sector.cores[planet.coreIndex];
    c.pinpointed = true;
  }
  return { value };
}

function bearingWord(dx, dy) {
  const words = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const a = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
  return words[Math.round(a / (Math.PI / 4)) % 8];
}

/** Collects a surface site and returns what it gave. */
export function collectSite(survey, planet, site) {
  if (planet.sitesTaken.includes(site.id)) return null;
  planet.sitesTaken.push(site.id);
  const star = currentStar(survey);
  const far = 1 + star.x / 1800;
  switch (site.kind) {
    case 'minerals': {
      const v = Math.round(site.amount * far);
      survey.credits += v;
      survey.stats.samples++;
      addLog(survey, 'sample', `Ore sample from ${planet.name}`, v);
      return { text: `Ore sample  +${v} marks`, color: '#ffd38a' };
    }
    case 'life': {
      const v = Math.round(site.amount * 1.6 * far);
      survey.credits += v;
      survey.stats.samples++;
      addLog(survey, 'life', `Living lantern-moss catalogued on ${planet.name}`, v);
      return { text: `Lantern-moss culture  +${v} marks`, color: '#9dffcf' };
    }
    case 'fuel': {
      const st = stats(survey);
      const gain = Math.min(st.fuelMax - survey.fuel, 22 + Math.round(site.amount / 3));
      survey.fuel += gain;
      addLog(survey, 'fuel', `Cracked volatile ice on ${planet.name}: +${gain} fuel`);
      return { text: `Volatile ice  +${gain} fuel`, color: '#8fd8ff' };
    }
    case 'probe': {
      const v = Math.round(site.amount * 1.3 * far);
      survey.credits += v;
      survey.hull = Math.min(stats(survey).hullMax, survey.hull + 12);
      addLog(survey, 'probe', `Probe salvaged on ${planet.name}: hull +12`, v);
      return { text: `Probe salvage  +${v} marks, +12 hull`, color: '#ffc0a0' };
    }
    case 'ruins': {
      const frag = CHOIR_FRAGMENTS[survey.fragments.length % CHOIR_FRAGMENTS.length];
      survey.fragments.push(frag.title);
      const core = nearestOpenCore(survey, star.x, star.y);
      let extra = '';
      if (core) {
        core.pinpointed = true;
        const cs = survey.sector.stars[core.starId];
        if (cs.known < 1) cs.known = 1;
        extra = ` Echo Core located: ${cs.name}.`;
      }
      survey.credits += 30;
      addLog(survey, 'ruins', `Choir ruins on ${planet.name}: "${frag.title}".${extra}`, 30);
      return { text: `Choir ruins: ${frag.title}`, color: '#c9b2ff', lore: frag, pinpoint: !!core };
    }
    case 'core': {
      const core = survey.sector.cores[planet.coreIndex];
      core.found = true;
      core.pinpointed = true;
      survey.coresHeld.push(core.index);
      survey.credits += 100;
      addLog(survey, 'core', `ECHO CORE ${survey.coresHeld.length}/${CORE_COUNT} recovered on ${planet.name}`, 100);
      return { text: `ECHO CORE ${survey.coresHeld.length} of ${CORE_COUNT} recovered`, color: '#7fffe0', core: true };
    }
    default:
      return null;
  }
}

export function upgradeCost(survey, key) {
  const lvl = survey.upgrades[key];
  return UPGRADES[key].costs[lvl] ?? null;
}

export function buyUpgrade(survey, key) {
  const cost = upgradeCost(survey, key);
  if (cost === null || survey.credits < cost) return false;
  survey.credits -= cost;
  survey.upgrades[key]++;
  if (key === 'hull') survey.hull += 30;
  if (key === 'scanner') {
    const s = currentStar(survey);
    senseAround(survey.sector, s.x, s.y, stats(survey).senseRadius);
  }
  addLog(survey, 'upgrade', `Installed ${UPGRADES[key].label} mk ${survey.upgrades[key]}`, -cost);
  return true;
}

export const FUEL_PRICE = 2;
export const HULL_PRICE = 2;

export function buyFuel(survey) {
  const need = Math.floor(stats(survey).fuelMax - survey.fuel);
  const units = Math.min(need, Math.floor(survey.credits / FUEL_PRICE));
  if (units <= 0) return 0;
  survey.fuel += units;
  survey.credits -= units * FUEL_PRICE;
  return units;
}

export function buyRepair(survey) {
  const need = Math.floor(stats(survey).hullMax - survey.hull);
  const units = Math.min(need, Math.floor(survey.credits / HULL_PRICE));
  if (units <= 0) return 0;
  survey.hull += units;
  survey.credits -= units * HULL_PRICE;
  return units;
}

/** True when any star is still in reach with the fuel aboard. */
export function canJumpAnywhere(survey) {
  return survey.sector.stars.some((s) => jumpBlocker(survey, s) === null);
}

/** Fuel the current system can still give: an outpost, a gas giant with reserve, or untaken ice. */
export function systemHasFuel(survey) {
  const star = currentStar(survey);
  if (star.outpost && survey.credits >= FUEL_PRICE * 5) return true;
  return star.planets.some((p) => (p.kind === 'gas' && p.skimReserve > 3)
    || (p.landable && p.features.includes('volatiles') && !p.sitesTaken.includes('fuel-0')));
}

/** Sets survey.ending when the run is over. */
export function checkEndings(survey) {
  if (survey.ending) return survey.ending;
  if (survey.hull <= 0) survey.ending = { kind: 'destroyed', title: 'HULL BREACHED', text: 'The Moth broke apart. Its last survey drifts on as a faint beacon.' };
  else if (tideDistance(survey) < 0) survey.ending = { kind: 'tide', title: 'TAKEN BY THE TIDE', text: 'The Pale Tide washed over the Moth. Stars went quiet, then the instruments.' };
  else if (!canJumpAnywhere(survey) && !systemHasFuel(survey)) survey.ending = { kind: 'stranded', title: 'ADRIFT', text: 'No fuel for another jump and none to be found here. The beacon is lit; nobody comes.' };
  return survey.ending;
}

export function declareVictory(survey) {
  survey.ending = { kind: 'victory', title: 'THE CHOIR SINGS AGAIN', text: 'Four Echo Cores sounded the Gate. The Reach is charted, and the Tide stops at the Lantern line.' };
}

export function surveyScore(survey) {
  const s = survey.stats;
  return s.scans * 40 + s.samples * 25 + survey.coresHeld.length * 500 + s.jumps * 10 + survey.codexPlanets.length * 5
    + (survey.ending?.kind === 'victory' ? 1500 + Math.max(0, Math.round(140 - survey.day) * 10) : 0);
}
