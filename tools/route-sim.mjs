// Balance check without a browser: an informed pilot (it knows where the Echo Cores are) flies
// each seed's sector with the game's own rules: shortest-fuel routes between cores, refuels at
// Lamp Stations and gas giants, scans every world it passes, and spends a fixed number of days
// in each system it visits. Prints whether the run reaches the Gate before the Tide, and how close.
//   node tools/route-sim.mjs [seeds=40] [daysPerSystem=2.5]

import { createSurvey, currentStar, completeScan, performJump, jumpBlocker, jumpPreview, collectSite, buyFuel, buyUpgrade, stats, passDays, tideDistance, checkEndings } from '../game/src/world/survey.js';
import { jumpFuelCost, CORE_COUNT } from '../game/src/world/sector.js';
import { dist } from '../game/src/core/random.js';

const seeds = Number(process.argv[2] ?? 40);
const daysPerSystem = Number(process.argv[3] ?? 2.5);

/** Fewest-days route from the current star to a goal over stars the drive can reach. */
function plan(survey, goalId) {
  const stars = survey.sector.stars;
  const st = stats(survey);
  const start = survey.starId;
  const best = new Map([[start, 0]]);
  const prev = new Map();
  const open = [start];
  while (open.length) {
    open.sort((a, b) => best.get(a) - best.get(b));
    const id = open.shift();
    if (id === goalId) break;
    const here = stars[id];
    for (const t of stars) {
      if (t.id === id || t.lost) continue;
      const d = dist(here.x, here.y, t.x, t.y);
      if (d > st.jumpRange) continue;
      // Cost in days, with fuel priced as days so murky jumps are avoided when there is a way round.
      const c = best.get(id) + jumpPreview({ ...survey, starId: id }, t).days + daysPerSystem + jumpFuelCost(survey.sector, here, t, st.efficiency) / 30;
      if (c < (best.get(t.id) ?? Infinity)) {
        best.set(t.id, c);
        prev.set(t.id, id);
        if (!open.includes(t.id)) open.push(t.id);
      }
    }
  }
  if (!prev.has(goalId)) return null;
  const path = [];
  for (let id = goalId; id !== start; id = prev.get(id)) path.unshift(id);
  return path;
}

/** What a pilot does inside a system: scan everything, land for cores and fuel, skim, trade. */
function workSystem(survey) {
  const star = currentStar(survey);
  for (const p of star.planets) completeScan(survey, p);
  for (const p of star.planets) {
    if (p.features.includes('core') && !survey.sector.cores[p.coreIndex].found) {
      collectSite(survey, p, { id: 'core-0', kind: 'core', amount: 0 });
      passDays(survey, 1);
    }
    if (p.features.includes('volatiles') && survey.fuel < stats(survey).fuelMax - 30) {
      collectSite(survey, p, { id: 'fuel-0', kind: 'fuel', amount: 40 });
      passDays(survey, 1);
    }
    if (p.kind === 'gas' && p.skimReserve > 0 && survey.fuel < stats(survey).fuelMax - 20) {
      const gain = Math.min(p.skimReserve, stats(survey).fuelMax - survey.fuel);
      survey.fuel += gain;
      p.skimReserve -= gain;
      passDays(survey, gain / stats(survey).scoopRate / 40);
    }
  }
  if (star.outpost) {
    for (const key of ['drive', 'tank', 'scoop']) buyUpgrade(survey, key);
    buyFuel(survey);
  }
  passDays(survey, daysPerSystem);
}

function hasFuel(star) {
  return star.outpost || star.planets.some((p) => (p.kind === 'gas' && p.skimReserve > 20) || (p.features.includes('volatiles') && !p.sitesTaken.includes('fuel-0')));
}

function run(seed) {
  const survey = createSurvey(seed);
  workSystem(survey);
  const goals = survey.sector.cores.map((c) => c.starId).sort((a, b) => survey.sector.stars[a].x - survey.sector.stars[b].x);
  goals.push(survey.sector.gateId);
  let minGap = Infinity, refuels = 0;
  for (const goal of goals) {
    while (survey.starId !== goal) {
      if (survey.stats.jumps > 80) return { seed, result: 'wandering', day: Math.round(survey.day), cores: survey.coresHeld.length };
      const path = plan(survey, goal);
      if (!path) return { seed, result: 'no route', day: survey.day, cores: survey.coresHeld.length };
      let next = survey.sector.stars[path[0]];
      // Running low: detour to the cheapest reachable star that sells or holds fuel.
      const left = survey.fuel - jumpPreview(survey, next).fuel;
      if (left < 30 && !hasFuel(next)) {
        const stops = survey.sector.stars.filter((t) => hasFuel(t) && !jumpBlocker(survey, t));
        stops.sort((a, b) => jumpPreview(survey, a).fuel - b.x / 40 - (jumpPreview(survey, b).fuel - a.x / 40));
        if (stops.length) next = stops[0];
      }
      if (jumpBlocker(survey, next)) return { seed, result: `stuck: ${jumpBlocker(survey, next)}`, day: survey.day, cores: survey.coresHeld.length, fuel: Math.round(survey.fuel) };
      performJump(survey, next);
      if (next.outpost) refuels++;
      minGap = Math.min(minGap, tideDistance(survey));
      if (checkEndings(survey)) return { seed, result: survey.ending.kind, day: Math.round(survey.day), cores: survey.coresHeld.length };
      workSystem(survey);
    }
  }
  const won = survey.coresHeld.length >= CORE_COUNT;
  return { seed, result: won ? 'victory' : 'gate without cores', day: Math.round(survey.day), jumps: survey.stats.jumps, minGap: Math.round(minGap), refuels };
}

const results = [];
for (let s = 1; s <= seeds; s++) results.push(run(s));
for (const r of results) console.log(JSON.stringify(r));
const wins = results.filter((r) => r.result === 'victory');
console.log(`${wins.length}/${seeds} victories at ${daysPerSystem} days a system; days ${Math.min(...wins.map((r) => r.day))}-${Math.max(...wins.map((r) => r.day))}, tightest tide gap ${Math.min(...wins.map((r) => r.minGap))} ly`);
