// Scripted play in headless Chromium: launches a survey and plays with keyboard and mouse
// for a while (thrust, turn, scan, land, drive, dock, chart jumps), failing on any console
// error, page error or network request. Prints the mode visited each few seconds.
//   node tools/playtest.mjs [seconds=120] [seed=5]

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { serveGame } from './shoot.mjs';

const seconds = Number(process.argv[2] ?? 120);
const seed = Number(process.argv[3] ?? 5);
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? '/home/choo2/.cache/plannet-stats-visible-verify/node_modules', 'x.js'));
const { chromium } = require('playwright');

const { server, port } = await serveGame();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.stack ?? e.message}`));
page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${port}`)) problems.push(`network: ${r.url()}`); });

await page.goto(`http://localhost:${port}/index.html?seed=${seed}`);
await page.waitForFunction(() => Boolean(window.paleTide?.mode), null, { timeout: 10000 });
await page.waitForTimeout(500);
await page.keyboard.press('Enter');

const state = () => page.evaluate(() => {
  const g = window.paleTide;
  const s = g.survey;
  return { mode: g.mode.name, day: s ? Math.floor(s.day) : 0, fuel: s ? Math.floor(s.fuel) : 0, hull: s ? Math.floor(s.hull) : 0, credits: s?.credits ?? 0, cores: s?.coresHeld.length ?? 0, jumps: s?.stats.jumps ?? 0, scans: s?.stats.scans ?? 0, landings: s?.stats.landings ?? 0, ending: s?.ending?.kind ?? null, ...roverState(g.mode) };
  // On the ground: which world, air left, sites still open and how far the nearest one is.
  function roverState(m) {
    if (m.name !== 'surface') return {};
    const r = m.rover;
    const open = m.sites.filter((x) => !m.planet.sitesTaken.includes(x.id)).map((x) => Math.round(Math.hypot(x.x - r.x, x.y - r.y)));
    return { world: m.planet.name, o2: Math.round(m.o2), open: open.length, nearest: open.length ? Math.min(...open) : null, speed: Math.round(r.speed) };
  }
});

/**
 * One step of a goal-seeking pilot that flies with the keys a player has: picks the nearest unscanned
 * world (or a landable world not yet visited, or the jump limit), steers its velocity toward it by
 * turning and thrusting, holds E in scan range, brakes and presses L to land, M once past the limit.
 */
async function guidedFlightStep() {
  const plan = await page.evaluate(() => {
    const g = window.paleTide, m = g.mode, s = g.survey, sh = m.ship;
    // The mode may have changed (landed, docked, ended) since the state was read.
    if (m.name !== 'flight') return null;
    const at = (p) => [Math.cos(p.angle) * p.orbit, Math.sin(p.angle) * p.orbit];
    const d2 = (p) => { const [x, y] = at(p); return Math.hypot(x - sh.x, y - sh.y); };
    const near = (list) => list.sort((a, b) => d2(a) - d2(b))[0];
    const unscanned = near(m.star.planets.filter((p) => !p.scanned));
    // One landing a world: the pilot moves on even when its rover came back empty-handed.
    const landed = (window.__pilotLanded ??= new Set());
    const unvisited = near(m.star.planets.filter((p) => p.scanned && p.landable && !landed.has(p.id)));
    // After 70 s in one system the pilot heads out to jump, finished or not, so a run sees the chart and stations.
    const linger = m.time > 70;
    let goal, kind, body = null;
    if (unscanned && !linger) { goal = at(unscanned); kind = 'scan'; body = unscanned; }
    else if (unvisited && s.fuel > 15 && !linger) { goal = at(unvisited); kind = 'land'; body = unvisited; }
    else {
      const out = Math.atan2(sh.y, sh.x);
      goal = [Math.cos(out) * (m.star.wellRadius + 300), Math.sin(out) * (m.star.wellRadius + 300)];
      kind = Math.hypot(sh.x, sh.y) > m.star.wellRadius + 40 ? 'jump' : 'leave';
    }
    // Never fly through the star: when the straight line passes its corona, aim for a point beside it.
    const keepOut = 380; // past the widest corona (2.4 star radii)
    const lx = goal[0] - sh.x, ly = goal[1] - sh.y, ll = Math.hypot(lx, ly) || 1;
    const along = Math.max(0, Math.min(ll, (-sh.x * lx - sh.y * ly) / ll));
    const cx = sh.x + (lx / ll) * along, cy = sh.y + (ly / ll) * along;
    if (Math.hypot(cx, cy) < keepOut && along > 0 && along < ll) {
      const side = Math.atan2(cy, cx) || Math.atan2(sh.y, sh.x) + Math.PI / 2;
      goal = [Math.cos(side) * (keepOut + 150), Math.sin(side) * (keepOut + 150)];
    }
    const dx = goal[0] - sh.x, dy = goal[1] - sh.y, d = Math.hypot(dx, dy);
    const stopAt = kind === 'scan' ? body.radius + 200 : kind === 'land' ? body.radius + 40 : 0;
    const speed = Math.max(0, Math.min(170, (d - stopAt) * 0.45));
    const dvx = (dx / (d || 1)) * speed - sh.vx, dvy = (dy / (d || 1)) * speed - sh.vy;
    const want = Math.atan2(dvy, dvx);
    const diff = ((want - sh.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    // Too fast toward the goal: the S retro-burn slows the Moth without turning it around.
    const v = Math.hypot(sh.vx, sh.vy), dv = Math.hypot(dvx, dvy);
    const slowing = v > 20 && (dvx * sh.vx + dvy * sh.vy) < -0.6 * v * dv;
    return {
      kind,
      turn: Math.abs(diff) < 0.12 ? '' : diff > 0 ? 'd' : 'a',
      thrust: !slowing && dv > 18 && Math.abs(diff) < 0.4,
      scan: kind === 'scan' && !!m.scan.target && !m.scan.target.body.scanned,
      land: !!m.near && m.near.ok && m.near.verb === 'Land on' && kind === 'land' && m.near.b.body === body && !!landed.add(body.id),
      brake: slowing || (!!m.near && !m.near.ok && kind === 'land'),
    };
  });
  if (!plan) return;
  if (plan.kind === 'jump') { await page.keyboard.press('m'); return; }
  if (plan.land) { await page.keyboard.press('l'); return; }
  const keys = [plan.turn, plan.thrust ? 'w' : '', plan.brake ? 's' : '', plan.scan ? 'e' : ''].filter(Boolean);
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(plan.scan ? 600 : 140);
  for (const k of keys) await page.keyboard.up(k);
}

const visited = new Set();
const t0 = Date.now();
let step = 0;
while (Date.now() - t0 < seconds * 1000) {
  const st = await state();
  visited.add(st.mode);
  if (step % 10 === 0) console.log(`${Math.round((Date.now() - t0) / 1000)}s`, JSON.stringify(st));
  step++;
  const r = Math.random();
  if (st.mode === 'flight' && r < 0.8) {
    await guidedFlightStep();
  } else if (st.mode === 'flight') {
    if (r < 0.83) {
      // Steer toward the nearest unscanned world with the mouse, then scan it.
      const pt = await page.evaluate(() => {
        const m = window.paleTide.mode;
        if (m.name !== 'flight') return null;
        const p = m.star.planets.find((q) => !q.scanned) ?? m.star.planets[0];
        if (!p) return null;
        return m.toScreen(Math.cos(p.angle) * p.orbit, Math.sin(p.angle) * p.orbit);
      });
      if (pt) {
        await page.mouse.move(pt[0], pt[1]);
        await page.mouse.down();
        await page.waitForTimeout(700);
        await page.mouse.up();
      }
    } else if (r < 0.35) {
      await page.keyboard.down('e');
      await page.waitForTimeout(1200);
      await page.keyboard.up('e');
    } else if (r < 0.5) {
      await page.keyboard.down('s');
      await page.waitForTimeout(600);
      await page.keyboard.up('s');
    } else if (r < 0.62) {
      await page.keyboard.down('w');
      await page.keyboard.down(r < 0.56 ? 'a' : 'd');
      await page.waitForTimeout(500);
      await page.keyboard.up('w');
      await page.keyboard.up('a');
      await page.keyboard.up('d');
    } else if (r < 0.72) {
      await page.keyboard.press('m');
    } else if (r < 0.76) {
      await page.keyboard.press('c');
      await page.waitForTimeout(300);
      await page.keyboard.press('c');
    } else {
      await page.mouse.wheel(0, r < 0.88 ? 120 : -120);
      await page.waitForTimeout(200);
    }
  } else if (st.mode === 'chart') {
    // Pick the reachable star farthest east, and jump (escape the well first if needed).
    const pick = await page.evaluate(() => {
      const g = window.paleTide;
      const m = g.mode;
      const s = g.survey;
      const here = s.sector.stars[s.starId];
      const ok = s.sector.stars.filter((t) => t !== here && !t.lost && Math.hypot(t.x - here.x, t.y - here.y) < 360 + 110 * s.upgrades.drive);
      ok.sort((a, b) => b.x - a.x);
      return ok.length ? ok[Math.floor(Math.random() * Math.min(3, ok.length))].id : null;
    });
    if (pick !== null) {
      const pt = await page.evaluate((id) => {
        const g = window.paleTide;
        const st = g.survey.sector.stars[id];
        const s = g.s, w = g.w, h = g.h;
        const x0 = 322 * s, y0 = 70 * s, x1 = w - 16 * s, y1 = h - 16 * s;
        const k = Math.min((x1 - x0) / 3000, (y1 - y0) / 1800);
        const ox = x0 + ((x1 - x0) - 3000 * k) / 2, oy = y0 + ((y1 - y0) - 1800 * k) / 2;
        return [ox + st.x * k, oy + st.y * k];
      }, pick);
      await page.mouse.click(pt[0], pt[1]);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1500);
    }
    if ((await state()).mode === 'chart') {
      await page.keyboard.press('m');
      await page.keyboard.down('w');
      await page.waitForTimeout(2500);
      await page.keyboard.up('w');
    }
  } else if (st.mode === 'surface') {
    // Rover driver with the keys a player has: nearest open site while the air lasts, then the lander.
    const plan = await page.evaluate(() => {
      const m = window.paleTide.mode, r = m.rover;
      // The rover may have lifted off (air out) since the state was read.
      if (m.name !== 'surface') return null;
      const d = (p) => Math.hypot(p.x - r.x, p.y - r.y);
      const open = m.sites.filter((x) => !m.planet.sitesTaken.includes(x.id)).sort((a, b) => d(a) - d(b));
      const home = d(m.lander);
      // Head back once the air left would only just cover the drive home (150 m/s, plus slack).
      const goal = open.length && m.o2 > home / 110 + 6 ? open[0] : m.lander;
      const diff = ((Math.atan2(goal.y - r.y, goal.x - r.x) - r.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const dist = d(goal);
      // Short pulses on the approach: the rover stops inside the 62 m survey reach, not past it.
      return { atGoal: dist < 36 && Math.abs(r.speed) < 40, home: goal === m.lander, turn: Math.abs(diff) < 0.15 ? '' : diff > 0 ? 'd' : 'a', go: Math.abs(diff) < 1.1 && dist > 30, pulse: dist < 160 ? 60 : 160 };
    });
    if (!plan) { /* left the surface */ }
    else if (plan.atGoal && plan.home) await page.keyboard.press('l');
    else if (plan.atGoal) {
      await page.keyboard.down('e');
      await page.waitForTimeout(1300);
      await page.keyboard.up('e');
    } else {
      const keys = [plan.turn, plan.go ? 'w' : ''].filter(Boolean);
      for (const k of keys) await page.keyboard.down(k);
      await page.waitForTimeout(plan.pulse);
      for (const k of keys) await page.keyboard.up(k);
    }
  } else if (st.mode === 'outpost') {
    for (const [x, y] of [[700, 160], [1000, 160], [1100, 240], [1100, 290]]) await page.mouse.click(x, y);
    await page.keyboard.press('Escape');
  } else if (st.mode === 'codex') {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('c');
  } else if (st.mode === 'ending') {
    await page.waitForTimeout(1500);
    await page.keyboard.press('r');
  } else if (st.mode === 'title') {
    await page.keyboard.press('Enter');
  }
  await page.waitForTimeout(100);
}
console.log('final', JSON.stringify(await state()));
console.log('damage log (this survey):', JSON.stringify(await page.evaluate(() => {
  const counts = {};
  for (const e of window.paleTide.survey?.log ?? []) if (e.kind === 'danger') counts[e.text.replace(/ [A-Z][\w' -]+$/, '')] = (counts[e.text.replace(/ [A-Z][\w' -]+$/, '')] ?? 0) + 1;
  return counts;
})));
console.log('modes visited:', [...visited].join(', '));
await browser.close();
server.close();
if (problems.length) {
  console.log(`PROBLEMS (${problems.length}):\n${[...new Set(problems)].slice(0, 20).join('\n')}`);
  process.exitCode = 1;
} else console.log('no console errors, no network requests');
