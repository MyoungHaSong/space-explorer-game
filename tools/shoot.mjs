// Takes the entry's screenshots: serves game/ locally, opens each scene listed in shots.json
// in headless Chromium at 1280x800, lets the game run, and saves a JPEG under 256 KiB.
//   node tools/shoot.mjs [outDir] [shotsFile]     (defaults: screenshots/, shots.json)
// Playwright is resolved from PLAYWRIGHT_DIR (a node_modules directory holding playwright).

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const gameDir = join(root, 'game');
const outDir = process.argv[2] ?? join(root, 'screenshots');
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? '/home/choo2/.cache/plannet-stats-visible-verify/node_modules', 'x.js'));
const { chromium } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

/** Serves game/ on a free localhost port the OS picks; resolves to { server, port }. */
export function serveGame() {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(gameDir, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, port: server.address().port })));
}

async function main() {
  const shots = JSON.parse(readFileSync(process.argv[3] ?? join(root, 'shots.json'), 'utf8'));
  mkdirSync(outDir, { recursive: true });
  const { server, port } = await serveGame();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${port}`)) problems.push(`network: ${r.url()}`); });
  for (const shot of shots) {
    await page.goto(`http://localhost:${port}/index.html${shot.query}`);
    // main.js fetches its modules with import() at boot: wait for the game object to hold a mode.
    await page.waitForFunction(() => Boolean(window.paleTide?.mode), null, { timeout: 10000 });
    // `until` is a page expression: the game holds still on the first frame it is true, and that
    // frame is the shot. Shot scenes step a fixed 1/60 s a frame, so the same frame every run.
    if (shot.until) {
      await page.evaluate((expr) => { window.paleTide.freezeWhen = new Function(`return (${expr});`); }, shot.until);
      await page.waitForFunction(() => window.paleTide.frozen, null, { timeout: 10000, polling: 'raf' });
    } else await page.waitForTimeout(shot.wait ?? 1500);
    let quality = 90, buf;
    do {
      buf = await page.screenshot({ type: 'jpeg', quality });
      quality -= 4;
    } while (buf.length > 250 * 1024 && quality > 40);
    writeFileSync(join(outDir, shot.name), buf);
    console.log(`${shot.name}: ${buf.length} bytes (q${quality + 4})`);
  }
  await browser.close();
  server.close();
  if (problems.length) {
    console.log(`PROBLEMS (${problems.length}):\n${problems.slice(0, 30).join('\n')}`);
    process.exitCode = 1;
  } else console.log('no console errors, no network requests');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
