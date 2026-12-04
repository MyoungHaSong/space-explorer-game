// Robustness sweep: for each seed, opens every star of the sector in flight and every landable
// world on the surface, the chart, codex and outpost, steps each scene for a moment, and reports
// any console error or page exception with the scene that raised it.
//   node tools/sweep.mjs [firstSeed] [lastSeed]      (defaults: 1 8)

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { serveGame } from './shoot.mjs';

const first = Number(process.argv[2] ?? 1), last = Number(process.argv[3] ?? 8);
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? '/home/choo2/.cache/plannet-stats-visible-verify/node_modules', 'x.js'));
const { chromium } = require('playwright');

const { server, port } = await serveGame();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const problems = [];
let scene = 'boot';
page.on('console', (m) => { if (m.type() === 'error') problems.push(`${scene}: ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`${scene}: ${e.stack ?? e.message}`));

/** Lets the page run a few animation frames so the scene's update and draw both run. */
const frames = (n) => page.evaluate((k) => new Promise((done) => {
  const tick = () => (k-- > 0 ? requestAnimationFrame(tick) : done());
  tick();
}), n);

let stars = 0, worlds = 0;
for (let seed = first; seed <= last; seed++) {
  scene = `seed ${seed} boot`;
  await page.goto(`http://localhost:${port}/index.html?seed=${seed}`);
  await page.waitForFunction(() => Boolean(window.paleTide?.mode), null, { timeout: 10000 });
  await frames(5);
  await page.evaluate((s) => window.paleTide.newSurvey(s), seed);
  const count = await page.evaluate(() => window.paleTide.survey.sector.stars.length);
  for (let id = 0; id < count; id++) {
    const info = await page.evaluate((sid) => {
      const g = window.paleTide;
      const star = g.survey.sector.stars[sid];
      g.survey.starId = sid;
      star.visited = true;
      g.setMode('flight', { arrival: 'jump' });
      return { name: star.name, landable: star.planets.filter((p) => p.landable).map((p) => p.id), station: Boolean(star.station) };
    }, id);
    scene = `seed ${seed} flight ${info.name}`;
    await frames(6);
    stars++;
    for (const pid of info.landable) {
      scene = `seed ${seed} surface ${pid}`;
      await page.evaluate((p) => {
        const g = window.paleTide;
        const planet = g.survey.sector.stars[g.survey.starId].planets.find((q) => q.id === p);
        g.setMode('surface', { planet, o2: 40 });
      }, pid);
      await frames(4);
      worlds++;
    }
    if (info.station) {
      scene = `seed ${seed} outpost ${info.name}`;
      await page.evaluate(() => {
        const g = window.paleTide;
        g.setMode('outpost', { station: g.survey.sector.stars[g.survey.starId].station });
      });
      await frames(4);
    }
  }
  for (const m of ['chart', 'codex']) {
    scene = `seed ${seed} ${m}`;
    await page.evaluate((name) => window.paleTide.setMode(name, {}), m);
    await frames(6);
  }
  console.log(`seed ${seed}: ${count} stars swept, problems so far ${problems.length}`);
}
await browser.close();
server.close();
console.log(`${stars} systems and ${worlds} surfaces opened`);
if (problems.length) {
  console.log(`PROBLEMS (${problems.length}):\n${problems.slice(0, 30).join('\n')}`);
  process.exitCode = 1;
} else console.log('no console errors');
